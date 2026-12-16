import {randomUUID} from 'node:crypto';
import {highFiveObstacle, type HighFiveCommand, type HighFiveNotice, type WorldPose} from '../../shared/plaza-world';

type Participant = {id: string; peer: {nickname?: string; pose: WorldPose} | null};
type Reason = Extract<HighFiveNotice, {type: 'high-five-end'}>['reason'];

type Invitation<T> = {
  id: string;
  from: T;
  to: T;
  expires: number;
  accepting: boolean;
};

// Key by socket instance so a reconnected account can't inherit an invitation.
export function createHighFives<T extends Participant>(
  online: ReadonlyMap<string, T>,
  friends: (a: string, b: string) => Promise<boolean>,
  notify: (player: T, notice: HighFiveNotice) => void,
  play: (fromId: string, toId: string) => void,
  now = Date.now,
) {
  const pending = new Map<T, Invitation<T>>();
  const cooldown = new WeakMap<T, number>();
  const playing = new WeakMap<T, number>();
  const checking = new WeakSet<T>();

  function obstacle(a: T, b: T): Reason | null {
    if (!a.peer || !b.peer || a === b || online.get(a.id) !== a || online.get(b.id) !== b) return 'unavailable';
    return highFiveObstacle(a.peer.pose, b.peer.pose);
  }

  function end(invite: Invitation<T>, reason?: Reason) {
    for (const player of [invite.from, invite.to]) {
      pending.delete(player);
      if (reason && online.get(player.id) === player) notify(player, {type: 'high-five-end', reason});
    }
  }

  async function allowed(from: T, to: T) {
    try { return await friends(from.id, to.id); }
    catch { return false; }
  }

  async function handle(sender: T, command: HighFiveCommand) {
    if (!sender.peer || online.get(sender.id) !== sender) return;
    const current = pending.get(sender);
    if (command.type === 'high-five-reply') {
      if (!current || current.id !== command.inviteId) return;
      if (!command.accept) return end(current, 'cancelled');
      if (current.to !== sender || current.accepting) return;
      current.accepting = true;
      const {from, to} = current;
      const ok = await allowed(from, to);
      if (pending.get(sender) !== current) return;
      if (now() >= current.expires) return end(current, 'expired');
      const reason = obstacle(from, to);
      if (!ok || reason) return end(current, reason ?? 'unavailable');
      end(current);
      playing.set(from, now() + 2200);
      playing.set(to, now() + 2200);
      play(from.id, to.id);
      return;
    }

    if (current || checking.has(sender)) return;
    const fail = (reason: Reason) => notify(sender, {type: 'high-five-end', reason});
    if ((cooldown.get(sender) ?? 0) > now() || (playing.get(sender) ?? 0) > now()) return fail('busy');
    cooldown.set(sender, now() + 3000);
    const target = online.get(command.targetId);
    if (!target || !target.peer || target === sender) return fail('unavailable');
    const initial = obstacle(sender, target);
    if (initial) return fail(initial);
    checking.add(sender);
    const ok = await allowed(sender, target);
    checking.delete(sender);
    // A simultaneous incoming invite may already have been accepted while the DB was busy.
    if (pending.has(sender) || online.get(sender.id) !== sender || (playing.get(sender) ?? 0) > now()) return;
    if (!ok) return fail('unavailable');
    const reason = obstacle(sender, target);
    if (reason) return fail(reason);
    if (pending.has(target) || (playing.get(target) ?? 0) > now()) return fail('busy');

    const invite = {id: randomUUID(), from: sender, to: target, expires: now() + 12000, accepting: false};
    for (const player of [sender, target]) {
      pending.set(player, invite);
      const incoming = player === target;
      notify(player, {type: 'high-five-pending', inviteId: invite.id, incoming,
        nickname: (incoming ? sender : target).peer?.nickname || 'フレンド'});
    }
  }

  function tick() {
    for (const [player, invite] of pending) {
      if (player !== invite.from) continue;
      const reason = now() >= invite.expires ? 'expired' : obstacle(invite.from, invite.to);
      if (reason) end(invite, reason);
    }
  }

  function remove(player: T) {
    const invite = pending.get(player);
    if (invite) end(invite, 'unavailable');
  }
  return {handle, tick, remove};
}

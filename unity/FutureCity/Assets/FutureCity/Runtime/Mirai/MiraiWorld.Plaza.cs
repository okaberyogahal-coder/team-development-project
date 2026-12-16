using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using MiraifuAvatarPrototype;
using UnityEngine;
using UnityEngine.Scripting;

namespace FutureCity
{
    public partial class MiraiWorld
    {
        [Serializable]
        sealed class PlazaPose
        {
            public float x, y, z, yaw, speed;
            public int action; // 0 = stand/walk, 1 = jump, 2 = sit
            public Vector3 Position => new Vector3(x, y, z);
            public Quaternion Rotation => Quaternion.Euler(0f, yaw, 0f);
        }

        [Serializable]
        sealed class PlazaPeer
        {
            public string id, nickname, gender, avatarId;
            public PlazaPose pose;
            public AvatarAppearance appearance;
            public MiraifuWebAvatarReceiver.WebChoice appearanceV3;
        }

        [Serializable]
        sealed class PlazaPoseUpdate
        {
            public string id;
            public PlazaPose pose;
        }

        [Serializable]
        sealed class PlazaRoomCounts
        {
            public int learn, story, cafe, hobby;
        }

        [Serializable]
        sealed class PlazaSpeakersPayload
        {
            public string[] ids;
        }

        [Serializable]
        sealed class PlazaUpdate
        {
            public string type, id, fromId, toId, roomId, requestId, code, message, text, emote;
            public PlazaPeer[] peers;
            public PlazaPeer peer;
            public PlazaPose pose;
            public PlazaPoseUpdate[] updates;
            public PlazaRoomCounts roomCounts;
            public PlazaRoomCounts counts;
            public bool hasRoomCounts;
        }

        struct PoseSnapshot
        {
            public float time;
            public Vector3 position;
            public float yaw;
            public float speed;
            public int action;
        }

        sealed class PlazaAvatar
        {
            public const int BufferCapacity = 12;
            public PlazaPeer peer;
            public GameObject model;
            public Collider hitbox;
            public ImportedAvatar imported;
            public readonly PoseSnapshot[] snapshots = new PoseSnapshot[BufferCapacity];
            public int snapshotCount;
            public Vector3 lastVelocity;
            public Vector3 visualPos;
            public float visualYaw;
            public float smoothAnimSpeed;
            public bool visualInitialized;

            public void PushSnapshot(PlazaPose pose, float now)
            {
                if (pose == null) return;
                Vector3 pos = pose.Position;
                if (snapshotCount > 0)
                {
                    var prev = snapshots[snapshotCount - 1];
                    float sqrJump = (pos - prev.position).sqrMagnitude;
                    if (sqrJump > 64f)
                    {
                        // Teleport / room transition: reset history so we snap cleanly.
                        snapshotCount = 0;
                        lastVelocity = Vector3.zero;
                        visualPos = pos;
                        visualYaw = pose.yaw;
                        smoothAnimSpeed = 0f;
                        visualInitialized = true;
                        if (model != null) model.transform.SetPositionAndRotation(pos, pose.Rotation);
                    }
                    else
                    {
                        float dt = now - prev.time;
                        if (dt > 0.005f && dt < 0.6f)
                        {
                            Vector3 instantVel = (pos - prev.position) / dt;
                            instantVel.y = Mathf.Clamp(instantVel.y, -15f, 15f);
                            float planarMag = new Vector2(instantVel.x, instantVel.z).magnitude;
                            if (planarMag > 12f)
                            {
                                float s = 12f / planarMag;
                                instantVel.x *= s;
                                instantVel.z *= s;
                            }
                            lastVelocity = Vector3.Lerp(lastVelocity, instantVel, 0.65f);
                        }
                        else if (dt >= 0.6f)
                        {
                            lastVelocity = Vector3.zero;
                        }
                        if (dt > 0.25f)
                        {
                            // Peer resumed moving after being idle: re-anchor the idle point just
                            // before this packet so the very first step glides smoothly without jumping.
                            var anchored = snapshots[snapshotCount - 1];
                            anchored.time = now - PlazaSendInterval;
                            snapshots[0] = anchored;
                            snapshotCount = 1;
                            lastVelocity = Vector3.zero;
                        }
                        if (pose.speed < 0.05f && pose.action == 0)
                            lastVelocity = Vector3.zero;
                    }
                }

                // Enforce strictly increasing timestamps when batched updates arrive in the same frame.
                float stamp = snapshotCount > 0 && now <= snapshots[snapshotCount - 1].time
                    ? snapshots[snapshotCount - 1].time + 0.001f
                    : now;

                if (snapshotCount == BufferCapacity)
                {
                    for (int i = 1; i < BufferCapacity; i++) snapshots[i - 1] = snapshots[i];
                    snapshotCount = BufferCapacity - 1;
                }
                snapshots[snapshotCount++] = new PoseSnapshot
                {
                    time = stamp,
                    position = pos,
                    yaw = pose.yaw,
                    speed = pose.speed,
                    action = pose.action,
                };
            }
        }

        [Serializable]
        sealed class PlazaAvatarReceipt
        {
            public string id;
            public Vector3 position, screen;
            public float yaw, speed;
            public MiraifuWebAvatarReceiver.WebChoice avatarChoice;
        }

        const float PlazaSendInterval = 0.05f;
        const float PlazaInterpDelay = 0.09f;
        const float PlazaMaxExtrapSeconds = 0.12f;

        readonly Dictionary<string, PlazaAvatar> plazaAvatars = new Dictionary<string, PlazaAvatar>();
        readonly Dictionary<Collider, string> plazaHitboxes = new Dictionary<Collider, string>();
        readonly Dictionary<string, int> serverRoomCounts = new Dictionary<string, int>();
        readonly HashSet<string> speakingPeerIds = new HashSet<string>();
        readonly PlazaPose reusablePlazaPose = new PlazaPose();
        bool sentInitialPlazaPose;
        bool hasServerRoomCounts;
        string pendingServerRoomId;
        string pendingServerRoomRequestId;
        bool pendingServerRoomTeleport;
        int roomRequestSeq;
        int lastSentPoseX, lastSentPoseY, lastSentPoseZ, lastSentPoseYaw, lastSentPoseSpeed, lastSentPoseAction;
        float sendPlazaPoseAt;

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void MelifePlazaPose(string json);
        [DllImport("__Internal")] static extern void MelifePlazaSelect(string id);
        [DllImport("__Internal")] static extern void MelifePlazaRoomRequest(string roomId, string requestId);
        [DllImport("__Internal")] static extern void MelifePlazaRoomLeave(string requestId);
#endif

        bool PlazaSessionReady => player != null && webSession != null && webSession.authenticated &&
            !creatingWebAvatar && !previewingWebAvatar;

        void ApplyServerRoomCounts(PlazaRoomCounts counts)
        {
            if (counts == null) return;
            serverRoomCounts["learn"] = counts.learn;
            serverRoomCounts["story"] = counts.story;
            serverRoomCounts["cafe"] = counts.cafe;
            serverRoomCounts["hobby"] = counts.hobby;
            hasServerRoomCounts = true;
        }

        void ResetPlazaRoomSync()
        {
            hasServerRoomCounts = false;
            serverRoomCounts.Clear();
            speakingPeerIds.Clear();
            pendingServerRoomId = null;
            pendingServerRoomRequestId = null;
            pendingServerRoomTeleport = false;
        }

        MiraiRoom FindRoomById(string roomId)
        {
            if (campus == null || string.IsNullOrEmpty(roomId)) return null;
            for (int i = 0; i < campus.Rooms.Count; i++)
                if (campus.Rooms[i].id == roomId) return campus.Rooms[i];
            return null;
        }

        void RequestEnterRoom(MiraiRoom r, bool teleportOnConfirm)
        {
            if (r == null) return;
#if UNITY_WEBGL && !UNITY_EDITOR
            if (PlazaSessionReady)
            {
                if (currentRoom == r)
                {
                    SetPanel(Panel.None);
                    return;
                }
                if (!string.IsNullOrEmpty(pendingServerRoomId))
                {
                    Toast("入室を確認しています…");
                    return;
                }
                pendingServerRoomId = r.id;
                pendingServerRoomTeleport = teleportOnConfirm;
                pendingServerRoomRequestId = "room-" + (++roomRequestSeq);
                MelifePlazaRoomRequest(r.id, pendingServerRoomRequestId);
                Toast($"{r.name}への入室を確認しています…");
                return;
            }
#endif
            if (teleportOnConfirm) TeleportIntoRoom(r);
            CommitEnterRoom(r);
        }

        void NotifyWebLeaveRoom()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            pendingServerRoomId = null;
            pendingServerRoomRequestId = null;
            pendingServerRoomTeleport = false;
            speakingPeerIds.Clear();
            if (PlazaSessionReady)
                MelifePlazaRoomLeave("leave-" + (++roomRequestSeq));
#endif
        }

        [Preserve]
        public void ApplyPlazaSpeakers(string json)
        {
            speakingPeerIds.Clear();
            if (string.IsNullOrEmpty(json)) return;
            var payload = JsonUtility.FromJson<PlazaSpeakersPayload>(json);
            if (payload?.ids == null) return;
            for (int i = 0; i < payload.ids.Length; i++)
                if (!string.IsNullOrEmpty(payload.ids[i])) speakingPeerIds.Add(payload.ids[i]);
        }

        [Preserve]
        public void ApplyPlazaUpdate(string json)
        {
            if (!PlazaSessionReady) return;
            var update = JsonUtility.FromJson<PlazaUpdate>(json);
            if (update == null) return;
            switch (update.type)
            {
                case "high-five": StartHighFive(update.fromId, update.toId); break;
                case "speech": ShowSpeechBubble(update.id, update.text); break;
                case "emote": StartPeerEmote(update.id, update.emote); break;
                case "snapshot":
                    ClearPlazaAvatars();
                    if (update.peers != null)
                        foreach (var peer in update.peers) AddPlazaAvatar(peer);
                    if (json.Contains("\"roomCounts\""))
                    {
                        ApplyServerRoomCounts(update.roomCounts);
                    }
                    else
                    {
                        ResetPlazaRoomSync();
                        if (currentRoom != null) LeaveRoomLocal(false, "広場の同期が切れたためロビーへ戻りました。");
                    }
                    break;
                case "joined": AddPlazaAvatar(update.peer); break;
                case "left":
                    RemovePlazaAvatar(update.id);
                    if (update.id != null) speakingPeerIds.Remove(update.id);
                    break;
                case "pose":
                    if (update.id != null && update.pose != null && plazaAvatars.TryGetValue(update.id, out var avatar))
                    {
                        avatar.peer.pose = update.pose;
                        avatar.PushSnapshot(update.pose, Time.unscaledTime);
                    }
                    break;
                case "poses":
                    if (update.updates != null)
                    {
                        float recvNow = Time.unscaledTime;
                        for (int i = 0; i < update.updates.Length; i++)
                        {
                            var item = update.updates[i];
                            if (item != null && item.id != null && item.pose != null && plazaAvatars.TryGetValue(item.id, out var batched))
                            {
                                batched.peer.pose = item.pose;
                                batched.PushSnapshot(item.pose, recvNow);
                            }
                        }
                    }
                    break;
                case "roomCounts":
                    if (json.Contains("\"counts\"")) ApplyServerRoomCounts(update.counts);
                    break;
                case "roomChanged":
                    if (json.Contains("\"counts\"")) ApplyServerRoomCounts(update.counts);
                    if (string.IsNullOrEmpty(update.roomId))
                    {
                        pendingServerRoomId = null;
                        pendingServerRoomRequestId = null;
                        pendingServerRoomTeleport = false;
                        speakingPeerIds.Clear();
                        if (currentRoom != null) LeaveRoomLocal(true);
                    }
                    else
                    {
                        var room = FindRoomById(update.roomId);
                        bool shouldTeleport = pendingServerRoomTeleport && pendingServerRoomId == update.roomId;
                        pendingServerRoomId = null;
                        pendingServerRoomRequestId = null;
                        pendingServerRoomTeleport = false;
                        if (room != null)
                        {
                            if (shouldTeleport || !room.Contains(player.transform.position))
                                TeleportIntoRoom(room);
                            CommitEnterRoom(room);
                        }
                    }
                    break;
                case "roomError":
                    if (json.Contains("\"counts\"")) ApplyServerRoomCounts(update.counts);
                    pendingServerRoomId = null;
                    pendingServerRoomRequestId = null;
                    pendingServerRoomTeleport = false;
                    Toast(string.IsNullOrEmpty(update.message) ? "入室できませんでした。" : update.message);
                    break;
                case "forceLeaveRoom":
                    pendingServerRoomId = null;
                    pendingServerRoomRequestId = null;
                    pendingServerRoomTeleport = false;
                    speakingPeerIds.Clear();
                    if (currentRoom != null) LeaveRoomLocal(true);
                    break;
            }
        }

        void AddPlazaAvatar(PlazaPeer peer)
        {
            if (string.IsNullOrEmpty(peer?.id) || peer.pose == null || peer.id == webSession.profile.userId) return;
            RemovePlazaAvatar(peer.id);
            var model = MiraiAvatar.Build(lib, transform, "PlazaAvatar_" + peer.id, 1f,
                WebSessionBridge.AvatarColor(peer.avatarId), Mat.FlowerWhite, false, 40);
            model.layer = PlayerWalker.PeopleLayer;
            model.transform.SetPositionAndRotation(peer.pose.Position, peer.pose.Rotation);
            var imported = model.GetComponent<ImportedAvatar>();
            if (imported != null && model.TryGetComponent<PersonAnimator>(out var animator)) animator.enabled = false;
            if (imported != null && (peer.appearanceV3 == null || !imported.TryApplyV3(peer.appearanceV3, out _)))
            {
                imported.SetGender(peer.gender);
                imported.ApplyAppearance(peer.appearance ?? AvatarAppearance.Preset(imported.Wardrobe, 0));
                if (imported.MissingGenderModel && imported.Appearance?.costume != 1)
                {
                    imported.SetGender(null);
                    imported.ApplyAppearance(AvatarAppearance.Preset(imported.Wardrobe, 0));
                }
            }
            var hitbox = model.AddComponent<CapsuleCollider>();
            hitbox.center = Vector3.up * 0.9f;
            hitbox.height = 1.8f;
            hitbox.radius = 0.42f;
            hitbox.isTrigger = true;
            var avatar = new PlazaAvatar
            {
                peer = peer,
                model = model,
                hitbox = hitbox,
                imported = imported,
                visualPos = peer.pose.Position,
                visualYaw = peer.pose.yaw,
                visualInitialized = true,
            };
            avatar.PushSnapshot(peer.pose, Time.unscaledTime);
            plazaAvatars.Add(peer.id, avatar);
            plazaHitboxes.Add(hitbox, peer.id);
        }

        void RemovePlazaAvatar(string id)
        {
            if (id == null || !plazaAvatars.Remove(id, out var avatar)) return;
            StopEmote(id);
            StopHighFives(id);
            RemoveSpeechBubble(id);
            DestroyPlazaAvatar(avatar);
            plazaHitboxes.Remove(avatar.hitbox);
        }

        void DestroyPlazaAvatar(PlazaAvatar avatar)
        {
            avatar.model.SetActive(false);
            Destroy(avatar.model);
        }

        void ClearPlazaAvatars()
        {
            StopAllEmotes();
            StopHighFives();
            ClearSpeechBubbles();
            foreach (var avatar in plazaAvatars.Values) DestroyPlazaAvatar(avatar);
            plazaAvatars.Clear();
            plazaHitboxes.Clear();
        }

        void LateUpdate()
        {
            float now = Time.unscaledTime;
            float dt = Mathf.Clamp(Time.unscaledDeltaTime, 0.0001f, 0.1f);
            float renderTime = now - PlazaInterpDelay;
            float posSmooth = 1f - Mathf.Exp(-24f * dt);
            float yawSmooth = 1f - Mathf.Exp(-20f * dt);
            float animSmooth = 1f - Mathf.Exp(-14f * dt);

            foreach (var avatar in plazaAvatars.Values)
            {
                var remote = avatar.model.transform;
                Vector3 targetPos = avatar.peer.pose.Position;
                float targetYaw = avatar.peer.pose.yaw;
                int targetAction = avatar.peer.pose.action;
                float packetSpeed = avatar.peer.pose.speed;

                int count = avatar.snapshotCount;
                if (count >= 2)
                {
                    if (renderTime <= avatar.snapshots[0].time)
                    {
                        var first = avatar.snapshots[0];
                        targetPos = first.position;
                        targetYaw = first.yaw;
                        targetAction = first.action;
                        packetSpeed = first.speed;
                    }
                    else if (renderTime >= avatar.snapshots[count - 1].time)
                    {
                        var latest = avatar.snapshots[count - 1];
                        float over = Mathf.Min(renderTime - latest.time, PlazaMaxExtrapSeconds);
                        // Gentle damped dead-reckoning only while moving; zero overshoot when stopped.
                        if (latest.speed > 0.08f && latest.action != 2 && over > 0f)
                        {
                            float damped = over * (1f - 0.35f * (over / PlazaMaxExtrapSeconds));
                            targetPos = latest.position + avatar.lastVelocity * damped;
                        }
                        else
                        {
                            targetPos = latest.position;
                        }
                        targetYaw = latest.yaw;
                        targetAction = latest.action;
                        packetSpeed = latest.speed;
                    }
                    else
                    {
                        // Constant-velocity linear interpolation between the two bracketing snapshots.
                        int idx = count - 2;
                        for (int i = count - 2; i >= 0; i--)
                        {
                            if (avatar.snapshots[i].time <= renderTime) { idx = i; break; }
                        }
                        var a = avatar.snapshots[idx];
                        var b = avatar.snapshots[idx + 1];
                        float span = Mathf.Max(0.001f, b.time - a.time);
                        float t = Mathf.Clamp01((renderTime - a.time) / span);
                        targetPos = Vector3.Lerp(a.position, b.position, t);
                        targetYaw = Mathf.LerpAngle(a.yaw, b.yaw, t);
                        targetAction = t < 0.5f ? a.action : b.action;
                        packetSpeed = Mathf.Lerp(a.speed, b.speed, t);
                    }
                }
                else if (count == 1)
                {
                    var only = avatar.snapshots[0];
                    targetPos = only.position;
                    targetYaw = only.yaw;
                    targetAction = only.action;
                    packetSpeed = only.speed;
                }

                Vector3 prevVisualPos = avatar.visualInitialized ? avatar.visualPos : targetPos;
                if (!avatar.visualInitialized || (prevVisualPos - targetPos).sqrMagnitude > 64f)
                {
                    avatar.visualPos = targetPos;
                    avatar.visualYaw = targetYaw;
                    avatar.visualInitialized = true;
                }
                else
                {
                    avatar.visualPos = Vector3.Lerp(prevVisualPos, targetPos, posSmooth);
                    avatar.visualYaw = Mathf.LerpAngle(avatar.visualYaw, targetYaw, yawSmooth);
                }

                remote.SetPositionAndRotation(avatar.visualPos, Quaternion.Euler(0f, avatar.visualYaw, 0f));

                if (avatar.imported != null)
                {
                    Vector3 delta = avatar.visualPos - prevVisualPos;
                    float visualPlanarSpeed = new Vector2(delta.x, delta.z).magnitude / dt;
                    float desiredAnimSpeed = targetAction == 2
                        ? 0f
                        : visualPlanarSpeed < 0.05f && packetSpeed < 0.08f
                            ? 0f
                            : Mathf.Lerp(visualPlanarSpeed, packetSpeed, 0.25f);
                    avatar.smoothAnimSpeed = Mathf.Lerp(avatar.smoothAnimSpeed, desiredAnimSpeed, animSmooth);
                    if (avatar.smoothAnimSpeed < 0.04f && desiredAnimSpeed == 0f) avatar.smoothAnimSpeed = 0f;
                    avatar.imported.UpdateMotion(avatar.smoothAnimSpeed, targetAction == 2, targetAction == 1);
                }
            }
            AnimateEmotes();
            AnimateHighFives();
#if UNITY_WEBGL && !UNITY_EDITOR
            if (!PlazaSessionReady || now < sendPlazaPoseAt) return;
            sendPlazaPoseAt = now - sendPlazaPoseAt > PlazaSendInterval ? now + PlazaSendInterval : sendPlazaPoseAt + PlazaSendInterval;
            var position = player.transform.position;
            float yaw = Mathf.Repeat(player.BodyYaw, 360f);
            if (yaw >= 360f || yaw < 0f) yaw = 0f;
            float spd = player.WalkingSpeed;
            int action = player.IsSitting ? 2 : player.IsJumping ? 1 : 0;
            int qx = Mathf.RoundToInt(position.x * 100f);
            int qy = Mathf.RoundToInt(position.y * 100f);
            int qz = Mathf.RoundToInt(position.z * 100f);
            int qYaw = Mathf.RoundToInt(yaw * 100f);
            int qSpd = Mathf.RoundToInt(spd * 100f);
            if (sentInitialPlazaPose && qx == lastSentPoseX && qy == lastSentPoseY && qz == lastSentPoseZ &&
                qYaw == lastSentPoseYaw && qSpd == lastSentPoseSpeed && action == lastSentPoseAction)
                return;
            sentInitialPlazaPose = true;
            lastSentPoseX = qx; lastSentPoseY = qy; lastSentPoseZ = qz; lastSentPoseYaw = qYaw; lastSentPoseSpeed = qSpd; lastSentPoseAction = action;
            reusablePlazaPose.x = position.x;
            reusablePlazaPose.y = position.y;
            reusablePlazaPose.z = position.z;
            reusablePlazaPose.yaw = yaw;
            reusablePlazaPose.speed = spd;
            reusablePlazaPose.action = action;
            MelifePlazaPose(JsonUtility.ToJson(reusablePlazaPose));
#endif
        }

        bool TrySelectPlazaAvatar(Ray ray, float maxDistance)
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            if (plazaAvatars.Count == 0) return false;
            var hits = Physics.RaycastAll(ray, maxDistance, 1 << PlayerWalker.PeopleLayer, QueryTriggerInteraction.Collide);
            string bestId = null;
            float bestDist = float.PositiveInfinity;
            for (int i = 0; i < hits.Length; i++)
            {
                if (hits[i].distance < bestDist && plazaHitboxes.TryGetValue(hits[i].collider, out var candidate))
                {
                    bestDist = hits[i].distance;
                    bestId = candidate;
                }
            }
            if (bestId == null) return false;
            player.StopAuto();
            PlayerWalker.LookWanted = false;
            PlayerWalker.SetFreeLook(false);
            MelifePlazaSelect(bestId);
            return true;
#else
            return false;
#endif
        }

        PlazaAvatarReceipt[] ReadPlazaAvatars()
        {
            var result = new PlazaAvatarReceipt[plazaAvatars.Count];
            int index = 0;
            foreach (var avatar in plazaAvatars.Values)
            {
                var remote = avatar.model.transform;
                result[index++] = new PlazaAvatarReceipt {
                    id = avatar.peer.id, position = remote.position, yaw = remote.eulerAngles.y, speed = avatar.peer.pose.speed,
                    screen = cam.WorldToViewportPoint(avatar.hitbox.bounds.center), avatarChoice = avatar.imported?.V3Choice
                };
            }
            return result;
        }
    }
}

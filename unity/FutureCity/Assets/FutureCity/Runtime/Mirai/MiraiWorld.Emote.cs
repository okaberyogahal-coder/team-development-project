using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Scripting;

namespace FutureCity
{
    public partial class MiraiWorld
    {
        const string SelfEmoteKey = "__self__";

        sealed class ActiveEmote
        {
            public EmotePose pose;
            public float started;
        }

        readonly Dictionary<string, ActiveEmote> activeEmotes = new Dictionary<string, ActiveEmote>();
        readonly List<string> finishedEmoteIds = new List<string>();

        [Preserve]
        public void PlayLocalEmote(string emoteKind)
        {
            if (player == null || player.body == null || creatingWebAvatar || previewingWebAvatar) return;
            if (!EmotePose.IsValidKind(emoteKind)) return;
            if (player.IsJumping || player.WalkingSpeed > 0.2f) return;

            StopEmote(SelfEmoteKey);
            var pose = new EmotePose(player.body, emoteKind);
            if (!pose.Ready) return;
            activeEmotes[SelfEmoteKey] = new ActiveEmote { pose = pose, started = Time.unscaledTime };
        }

        void StartPeerEmote(string peerId, string emoteKind)
        {
            if (string.IsNullOrEmpty(peerId) || !EmotePose.IsValidKind(emoteKind)) return;
            if (!plazaAvatars.TryGetValue(peerId, out var avatar) || avatar.model == null) return;
            if (avatar.peer.pose != null && (avatar.peer.pose.action == 1 || avatar.peer.pose.speed > 0.2f)) return;

            StopEmote(peerId);
            var pose = new EmotePose(avatar.model.transform, emoteKind);
            if (!pose.Ready) return;
            activeEmotes[peerId] = new ActiveEmote { pose = pose, started = Time.unscaledTime };
        }

        void RestoreEmotePoses()
        {
            foreach (var kv in activeEmotes) kv.Value.pose.Restore();
        }

        void StopEmote(string id)
        {
            if (string.IsNullOrEmpty(id)) return;
            if (activeEmotes.TryGetValue(id, out var em))
            {
                em.pose.Restore();
                activeEmotes.Remove(id);
            }
        }

        void StopAllEmotes()
        {
            foreach (var kv in activeEmotes) kv.Value.pose.Restore();
            activeEmotes.Clear();
        }

        void AnimateEmotes()
        {
            if (activeEmotes.Count == 0) return;
            float now = Time.unscaledTime;
            finishedEmoteIds.Clear();

            foreach (var kv in activeEmotes)
            {
                string id = kv.Key;
                var em = kv.Value;
                float elapsed = now - em.started;
                if (elapsed >= em.pose.duration || !em.pose.Ready)
                {
                    finishedEmoteIds.Add(id);
                    continue;
                }

                bool sitting = false;
                if (id == SelfEmoteKey)
                {
                    if (player == null || player.IsJumping || player.WalkingSpeed > 0.2f)
                    {
                        finishedEmoteIds.Add(id);
                        continue;
                    }
                    sitting = player.IsSitting;
                }
                else if (plazaAvatars.TryGetValue(id, out var avatar) && avatar.model != null)
                {
                    var peerPose = avatar.peer.pose;
                    if (peerPose != null && (peerPose.action == 1 || peerPose.speed > 0.2f))
                    {
                        finishedEmoteIds.Add(id);
                        continue;
                    }
                    sitting = peerPose != null && peerPose.action == 2;
                }
                else
                {
                    finishedEmoteIds.Add(id);
                    continue;
                }

                em.pose.Sample(elapsed, sitting);
            }

            for (int i = 0; i < finishedEmoteIds.Count; i++)
                StopEmote(finishedEmoteIds[i]);
        }
    }
}

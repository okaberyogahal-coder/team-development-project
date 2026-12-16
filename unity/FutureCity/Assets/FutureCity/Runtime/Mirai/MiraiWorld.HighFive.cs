using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace FutureCity
{
    public partial class MiraiWorld
    {
        sealed class HighFive
        {
            public string from, to;
            public HighFivePose a, b;
            public float started;
            public GameObject spark;

            public void Restore()
            {
                a.Restore();
                b.Restore();
            }
        }

        readonly List<HighFive> highFives = new List<HighFive>();

        Transform StandingBody(string id)
        {
            if (string.IsNullOrEmpty(id)) return null;
            if (id == webSession.profile.userId)
                return player.IsSitting || player.IsJumping || player.WalkingSpeed > .1f ? null : player.body;
            if (!plazaAvatars.TryGetValue(id, out var avatar)) return null;
            var pose = avatar.peer.pose;
            return pose.action == 0 && pose.speed <= .1f ? avatar.model.transform : null;
        }

        void StartHighFive(string from, string to)
        {
            if (from == to) return;
            var a = new HighFivePose(StandingBody(from));
            var b = new HighFivePose(StandingBody(to));
            if (!a.Ready || !b.Ready) return;
            StopHighFives(from);
            StopHighFives(to);
            StopEmote(from);
            StopEmote(to);
            string myId = webSession?.profile?.userId;
            if (!string.IsNullOrEmpty(myId) && (from == myId || to == myId)) StopEmote(SelfEmoteKey);
            highFives.Add(new HighFive { from = from, to = to, a = a, b = b, started = Time.unscaledTime });
        }

        void RestoreHighFivePoses()
        {
            // Restore before the next animator evaluation, even for culled avatars.
            foreach (var pair in highFives) pair.Restore();
        }

        void StopHighFives(string id = null)
        {
            for (int i = highFives.Count - 1; i >= 0; i--)
            {
                var pair = highFives[i];
                if (id == null || pair.from == id || pair.to == id) FinishHighFive(i);
            }
        }

        void FinishHighFive(int i)
        {
            var pair = highFives[i];
            pair.Restore();
            if (pair.spark)
            {
                Destroy(pair.spark.GetComponent<MeshFilter>().sharedMesh);
                Destroy(pair.spark);
            }
            highFives.RemoveAt(i);
        }

        void AnimateHighFives()
        {
            for (int i = highFives.Count - 1; i >= 0; i--)
            {
                var pair = highFives[i];
                float time = Time.unscaledTime - pair.started;
                if (time >= HighFivePose.Duration || !PlazaSessionReady || !pair.a.Ready || !pair.b.Ready ||
                    !StandingBody(pair.from) || !StandingBody(pair.to))
                {
                    FinishHighFive(i);
                    continue;
                }
                var contact = HighFivePose.Sample(pair.a, pair.b, time);
                float flash = (time - HighFivePose.Impact) / .34f;
                if (flash >= 0 && flash < 1 && cam && lib != null)
                {
                    if (!pair.spark) pair.spark = BuildHighFiveSpark();
                    var fx = pair.spark.transform;
                    fx.SetPositionAndRotation(contact, cam.transform.rotation);
                    fx.localScale = Vector3.one * (.75f + .55f * Mathf.Sin(flash * Mathf.PI));
                }
                else if (pair.spark) pair.spark.SetActive(false);
            }
        }

        GameObject BuildHighFiveSpark()
        {
            var mesh = new MeshBuilder();
            for (int i = 0; i < 8; i++)
            {
                var ray = Quaternion.Euler(0, 0, 22.5f + 45f * i) * Vector3.up;
                bool gold = i % 2 == 0;
                mesh.AddTube(new[] { ray * .16f, ray * (gold ? .29f : .23f) }, .012f, 6,
                    (int)(gold ? Mat.NeonAmber : Mat.NeonWhite));
            }
            return mesh.Build("HighFiveSpark", transform, lib, ShadowCastingMode.Off);
        }
    }
}

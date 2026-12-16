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
        sealed class PlazaUpdate
        {
            public string type, id, fromId, toId;
            public PlazaPeer[] peers;
            public PlazaPeer peer;
            public PlazaPose pose;
            public PlazaPoseUpdate[] updates;
        }

        sealed class PlazaAvatar
        {
            public PlazaPeer peer;
            public GameObject model;
            public Collider hitbox;
            public ImportedAvatar imported;
        }

        [Serializable]
        sealed class PlazaAvatarReceipt
        {
            public string id;
            public Vector3 position, screen;
            public float yaw, speed;
            public MiraifuWebAvatarReceiver.WebChoice avatarChoice;
        }

        readonly Dictionary<string, PlazaAvatar> plazaAvatars = new Dictionary<string, PlazaAvatar>();
        readonly Dictionary<Collider, string> plazaHitboxes = new Dictionary<Collider, string>();
        readonly PlazaPose reusablePlazaPose = new PlazaPose();
        bool sentInitialPlazaPose;
        int lastSentPoseX, lastSentPoseY, lastSentPoseZ, lastSentPoseYaw, lastSentPoseSpeed, lastSentPoseAction;
        float sendPlazaPoseAt;

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void MelifePlazaPose(string json);
        [DllImport("__Internal")] static extern void MelifePlazaSelect(string id);
#endif

        bool PlazaSessionReady => player != null && webSession != null && webSession.authenticated &&
            !creatingWebAvatar && !previewingWebAvatar;

        [Preserve]
        public void ApplyPlazaUpdate(string json)
        {
            if (!PlazaSessionReady) return;
            var update = JsonUtility.FromJson<PlazaUpdate>(json);
            if (update == null) return;
            switch (update.type)
            {
                case "high-five": StartHighFive(update.fromId, update.toId); break;
                case "snapshot":
                    ClearPlazaAvatars();
                    if (update.peers != null)
                        foreach (var peer in update.peers) AddPlazaAvatar(peer);
                    break;
                case "joined": AddPlazaAvatar(update.peer); break;
                case "left": RemovePlazaAvatar(update.id); break;
                case "pose":
                    if (update.id != null && update.pose != null && plazaAvatars.TryGetValue(update.id, out var avatar))
                        avatar.peer.pose = update.pose;
                    break;
                case "poses":
                    if (update.updates != null)
                    {
                        for (int i = 0; i < update.updates.Length; i++)
                        {
                            var item = update.updates[i];
                            if (item != null && item.id != null && item.pose != null && plazaAvatars.TryGetValue(item.id, out var batched))
                                batched.peer.pose = item.pose;
                        }
                    }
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
            plazaAvatars.Add(peer.id, new PlazaAvatar {peer = peer, model = model, hitbox = hitbox, imported = imported});
            plazaHitboxes.Add(hitbox, peer.id);
        }

        void RemovePlazaAvatar(string id)
        {
            if (id == null || !plazaAvatars.Remove(id, out var avatar)) return;
            StopHighFives(id);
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
            StopHighFives();
            foreach (var avatar in plazaAvatars.Values) DestroyPlazaAvatar(avatar);
            plazaAvatars.Clear();
            plazaHitboxes.Clear();
        }

        void LateUpdate()
        {
            float blend = 1f - Mathf.Exp(-16f * Time.unscaledDeltaTime);
            foreach (var avatar in plazaAvatars.Values)
            {
                var pose = avatar.peer.pose;
                var target = pose.Position;
                var remote = avatar.model.transform;
                if ((remote.position - target).sqrMagnitude > 64f) remote.SetPositionAndRotation(target, pose.Rotation);
                else remote.SetPositionAndRotation(Vector3.Lerp(remote.position, target, blend), Quaternion.Slerp(remote.rotation, pose.Rotation, blend));
                if (avatar.imported != null) avatar.imported.UpdateMotion(pose.speed, pose.action == 2, pose.action == 1);
            }
            AnimateHighFives();
#if UNITY_WEBGL && !UNITY_EDITOR
            if (!PlazaSessionReady || Time.unscaledTime < sendPlazaPoseAt) return;
            sendPlazaPoseAt = Time.unscaledTime + 0.1f;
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

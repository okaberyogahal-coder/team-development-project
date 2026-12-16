using UnityEngine;

namespace FutureCity
{
    // Procedural upper-body emote solver using world-space 2-link arm IK and axis-safe spine bowing.
    // Restored before Animator evaluation in Update(), applied after Animator in LateUpdate().
    public sealed class EmotePose
    {
        public readonly string kind;
        public readonly float duration;

        readonly Transform body;
        readonly Transform rArm, rElbow, rHand, rMiddle, rIndex, rPinky;
        readonly Transform lArm, lElbow, lHand, lMiddle, lIndex, lPinky;
        readonly Transform spine, chest, head;

        Vector3 baseBodyPos;
        Quaternion baseBodyRot;
        Quaternion baseRArm, baseRElbow, baseRHand;
        Quaternion baseLArm, baseLElbow, baseLHand;
        Quaternion baseSpine, baseChest, baseHead;
        bool applied;

        public EmotePose(Transform visual, string emoteKind)
        {
            body = visual;
            kind = emoteKind;
            duration = DurationFor(emoteKind);
            if (!body) return;

            var anim = body.GetComponentInChildren<Animator>();
            if (anim != null && anim.isHuman)
            {
                rArm = anim.GetBoneTransform(HumanBodyBones.RightUpperArm);
                rElbow = anim.GetBoneTransform(HumanBodyBones.RightLowerArm);
                rHand = anim.GetBoneTransform(HumanBodyBones.RightHand);
                rMiddle = anim.GetBoneTransform(HumanBodyBones.RightMiddleProximal);
                rIndex = anim.GetBoneTransform(HumanBodyBones.RightIndexProximal);
                rPinky = anim.GetBoneTransform(HumanBodyBones.RightLittleProximal);
                lArm = anim.GetBoneTransform(HumanBodyBones.LeftUpperArm);
                lElbow = anim.GetBoneTransform(HumanBodyBones.LeftLowerArm);
                lHand = anim.GetBoneTransform(HumanBodyBones.LeftHand);
                lMiddle = anim.GetBoneTransform(HumanBodyBones.LeftMiddleProximal);
                lIndex = anim.GetBoneTransform(HumanBodyBones.LeftIndexProximal);
                lPinky = anim.GetBoneTransform(HumanBodyBones.LeftLittleProximal);
                spine = anim.GetBoneTransform(HumanBodyBones.Spine);
                chest = anim.GetBoneTransform(HumanBodyBones.Chest);
                head = anim.GetBoneTransform(HumanBodyBones.Head);
            }

            if (!rArm || !lArm || !spine)
            {
                foreach (var bone in body.GetComponentsInChildren<Transform>())
                {
                    if (!rArm && bone.name == "RightArm")
                    {
                        rArm = bone;
                        rElbow = bone.Find("RightForeArm");
                        rHand = rElbow ? rElbow.Find("RightHand") : null;
                        if (rHand)
                        {
                            rMiddle = rMiddle ? rMiddle : rHand.Find("RightHandMiddle1");
                            rIndex = rIndex ? rIndex : rHand.Find("RightHandIndex1");
                            rPinky = rPinky ? rPinky : rHand.Find("RightHandPinky1");
                        }
                    }
                    else if (!lArm && bone.name == "LeftArm")
                    {
                        lArm = bone;
                        lElbow = bone.Find("LeftForeArm");
                        lHand = lElbow ? lElbow.Find("LeftHand") : null;
                        if (lHand)
                        {
                            lMiddle = lMiddle ? lMiddle : lHand.Find("LeftHandMiddle1");
                            lIndex = lIndex ? lIndex : lHand.Find("LeftHandIndex1");
                            lPinky = lPinky ? lPinky : lHand.Find("LeftHandPinky1");
                        }
                    }
                    else if (!spine && bone.name == "Spine")
                    {
                        spine = bone;
                    }
                    else if (!chest && (bone.name == "Spine1" || bone.name == "Spine2"))
                    {
                        chest = bone;
                    }
                    else if (!head && bone.name == "Head")
                    {
                        head = bone;
                    }
                }
            }
        }

        public bool Ready => body != null && body.gameObject.activeInHierarchy;

        public static bool IsValidKind(string emoteKind) =>
            emoteKind == "wave" || emoteKind == "clap" || emoteKind == "cheer" || emoteKind == "bow";

        public static float DurationFor(string emoteKind)
        {
            switch (emoteKind)
            {
                case "wave": return 2.2f;
                case "clap": return 2.2f;
                case "cheer": return 2.0f;
                case "bow": return 2.0f;
                default: return 2.0f;
            }
        }

        static float Ease(float a, float b, float time) => Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(a, b, time));

        void SaveBase()
        {
            baseBodyPos = body.localPosition;
            baseBodyRot = body.localRotation;
            if (rArm) baseRArm = rArm.localRotation;
            if (rElbow) baseRElbow = rElbow.localRotation;
            if (rHand) baseRHand = rHand.localRotation;
            if (lArm) baseLArm = lArm.localRotation;
            if (lElbow) baseLElbow = lElbow.localRotation;
            if (lHand) baseLHand = lHand.localRotation;
            if (spine) baseSpine = spine.localRotation;
            if (chest) baseChest = chest.localRotation;
            if (head) baseHead = head.localRotation;
            applied = true;
        }

        public void Restore()
        {
            if (!applied) return;
            applied = false;
            if (body)
            {
                body.localPosition = baseBodyPos;
                body.localRotation = baseBodyRot;
            }
            if (rArm) rArm.localRotation = baseRArm;
            if (rElbow) rElbow.localRotation = baseRElbow;
            if (rHand) rHand.localRotation = baseRHand;
            if (lArm) lArm.localRotation = baseLArm;
            if (lElbow) lElbow.localRotation = baseLElbow;
            if (lHand) lHand.localRotation = baseLHand;
            if (spine) spine.localRotation = baseSpine;
            if (chest) chest.localRotation = baseChest;
            if (head) head.localRotation = baseHead;
        }

        public void Sample(float time, bool sitting)
        {
            if (!Ready) return;
            SaveBase();

            Vector3 forward = body.forward;
            forward.y = 0f;
            if (forward.sqrMagnitude < 0.001f) forward = Vector3.forward;
            forward.Normalize();
            Vector3 up = Vector3.up;
            Vector3 right = Vector3.Cross(up, forward).normalized;

            float envelope = Ease(0f, 0.28f, time) * (1f - Ease(duration - 0.34f, duration, time));
            if (envelope <= 0.0001f) return;

            switch (kind)
            {
                case "wave":
                    SampleWave(time, envelope, forward, up, right);
                    break;
                case "clap":
                    SampleClap(time, envelope, forward, up, right);
                    break;
                case "cheer":
                    SampleCheer(time, envelope, sitting, forward, up, right);
                    break;
                case "bow":
                    SampleBow(time, forward, right);
                    break;
            }
        }

        void SampleWave(float time, float weight, Vector3 forward, Vector3 up, Vector3 right)
        {
            if (rArm && rElbow && rHand)
            {
                float reach = ArmReach(rArm, rElbow, rHand);
                float sway = Mathf.Sin(Mathf.Max(0f, time - 0.2f) * 14f);
                Vector3 wrist = rArm.position
                    + right * (reach * (0.36f + 0.16f * sway))
                    + up * (reach * (0.64f + 0.04f * Mathf.Cos(Mathf.Max(0f, time - 0.2f) * 14f)))
                    + forward * (reach * 0.26f);
                Vector3 pole = right * 0.85f - up * 0.55f - forward * 0.15f;
                SolveArm(rArm, rElbow, rHand, baseRArm, baseRElbow, wrist, pole, weight);
                AlignHandPalm(rHand, rMiddle, rIndex, rPinky, baseRHand, forward, (up + right * (0.25f * sway)).normalized, weight, true);
            }
            if (head)
            {
                float tilt = -7f * weight;
                RotateBoneWorld(head, baseHead, forward, tilt, weight);
            }
        }

        void SampleClap(float time, float weight, Vector3 forward, Vector3 up, Vector3 right)
        {
            if (rArm && rElbow && rHand && lArm && lElbow && lHand)
            {
                float reach = Mathf.Min(ArmReach(rArm, rElbow, rHand), ArmReach(lArm, lElbow, lHand));
                // 4 distinct claps: sharp brief touch (open == 0) and wide open swing (open == 1).
                float wave = Mathf.Sin(Mathf.Max(0f, time - 0.15f) * 12.5f);
                float open = Mathf.Pow(Mathf.Abs(wave), 0.72f);

                // Keep clapping cleanly out in front of the torso/hoodie and never let hands cross.
                Vector3 clapSpot = (rArm.position + lArm.position) * 0.5f
                    + forward * (reach * 0.68f)
                    - up * (reach * 0.10f);

                // Measure hand palm thickness/width so at contact the palms kiss instead of intersecting.
                float palmOffset = reach * 0.055f;
                float gap = palmOffset + reach * 0.26f * open;
                Vector3 fingerDir = (forward * 0.55f + up * 0.84f).normalized;

                // Place wrists slightly below/back of clapSpot along -fingerDir so the palms themselves meet at clapSpot.
                float handHalfLen = rMiddle ? Vector3.Distance(rHand.position, rMiddle.position) * 0.85f : reach * 0.11f;
                Vector3 wristCenter = clapSpot - fingerDir * handHalfLen;

                Vector3 rWrist = wristCenter + right * gap;
                Vector3 lWrist = wristCenter - right * gap;

                SolveArm(rArm, rElbow, rHand, baseRArm, baseRElbow, rWrist, right * 0.92f - up * 0.65f, weight);
                SolveArm(lArm, lElbow, lHand, baseLArm, baseLElbow, lWrist, -right * 0.92f - up * 0.65f, weight);

                AlignHandPalm(rHand, rMiddle, rIndex, rPinky, baseRHand, -right, fingerDir, weight, true);
                AlignHandPalm(lHand, lMiddle, lIndex, lPinky, baseLHand, right, fingerDir, weight, false);
            }
            if (head)
            {
                float nod = 5f * Mathf.Abs(Mathf.Sin(time * 6.25f)) * weight;
                RotateBoneWorld(head, baseHead, right, nod, weight);
            }
        }

        void SampleCheer(float time, float weight, bool sitting, Vector3 forward, Vector3 up, Vector3 right)
        {
            float pump = Mathf.Sin(Mathf.Max(0f, time - 0.16f) * 10.5f);
            if (rArm && rElbow && rHand)
            {
                float reach = ArmReach(rArm, rElbow, rHand);
                Vector3 wrist = rArm.position
                    + right * (reach * 0.34f)
                    + up * (reach * (0.78f + 0.08f * pump))
                    + forward * (reach * 0.18f);
                SolveArm(rArm, rElbow, rHand, baseRArm, baseRElbow, wrist, right * 0.9f - up * 0.45f, weight);
            }
            if (lArm && lElbow && lHand)
            {
                float reach = ArmReach(lArm, lElbow, lHand);
                Vector3 wrist = lArm.position
                    - right * (reach * 0.34f)
                    + up * (reach * (0.78f + 0.08f * pump))
                    + forward * (reach * 0.18f);
                SolveArm(lArm, lElbow, lHand, baseLArm, baseLElbow, wrist, -right * 0.9f - up * 0.45f, weight);
            }
            if (!sitting)
            {
                float hop = Mathf.Max(0f, pump) * 0.065f * weight;
                body.localPosition = baseBodyPos + new Vector3(0f, hop, 0f);
            }
            if (head)
            {
                RotateBoneWorld(head, baseHead, right, -7f * weight, weight);
            }
        }

        void SampleBow(float time, Vector3 forward, Vector3 right)
        {
            float bowWeight = Ease(0f, 0.46f, time) * (1f - Ease(1.26f, duration, time));
            if (bowWeight <= 0.0001f) return;

            if (spine || chest || head)
            {
                if (spine) RotateBoneWorld(spine, baseSpine, right, 20f * bowWeight, bowWeight);
                if (chest) RotateBoneWorld(chest, baseChest, right, 14f * bowWeight, bowWeight);
                if (head) RotateBoneWorld(head, baseHead, right, 8f * bowWeight, bowWeight);
            }
            else
            {
                body.localRotation = baseBodyRot * Quaternion.Euler(22f * bowWeight, 0f, 0f);
            }
        }

        static float ArmReach(Transform arm, Transform elbow, Transform hand)
        {
            return Vector3.Distance(arm.position, elbow.position) + Vector3.Distance(elbow.position, hand.position);
        }

        static void RotateBoneWorld(Transform bone, Quaternion baseLocal, Vector3 worldAxis, float degrees, float weight)
        {
            bone.rotation = Quaternion.AngleAxis(degrees, worldAxis) * bone.rotation;
            bone.localRotation = Quaternion.Slerp(baseLocal, bone.localRotation, weight);
        }

        static void AlignHandPalm(
            Transform hand,
            Transform middle,
            Transform index,
            Transform pinky,
            Quaternion baseHandLocal,
            Vector3 desiredPalmNormal,
            Vector3 desiredFingerDir,
            float weight,
            bool isRightHand)
        {
            if (!hand || !middle || !index || !pinky) return;
            Vector3 fingerVec = middle.position - hand.position;
            Vector3 across = index.position - pinky.position;
            if (fingerVec.sqrMagnitude < 1e-6f || across.sqrMagnitude < 1e-6f) return;
            // Right hand: Cross(middle - hand, index - pinky) points out of the palm (same as HighFivePose).
            // Left hand is mirrored, so the cross product is reversed.
            Vector3 currentNormal = isRightHand
                ? Vector3.Cross(fingerVec, across).normalized
                : Vector3.Cross(across, fingerVec).normalized;
            if (currentNormal.sqrMagnitude < 1e-6f) return;

            Quaternion currentFrame = Quaternion.LookRotation(currentNormal, fingerVec.normalized);
            Quaternion targetFrame = Quaternion.LookRotation(desiredPalmNormal.normalized, desiredFingerDir.normalized);
            Quaternion targetWorld = targetFrame * Quaternion.Inverse(currentFrame) * hand.rotation;
            hand.rotation = targetWorld;
            hand.localRotation = Quaternion.Slerp(baseHandLocal, hand.localRotation, weight);
        }

        static void SolveArm(
            Transform arm,
            Transform elbow,
            Transform hand,
            Quaternion baseArmLocal,
            Quaternion baseElbowLocal,
            Vector3 targetWrist,
            Vector3 poleHint,
            float weight)
        {
            Vector3 start = arm.position;
            float upper = Vector3.Distance(start, elbow.position);
            float lower = Vector3.Distance(elbow.position, hand.position);
            if (upper < 0.01f || lower < 0.01f) return;

            Vector3 toTarget = targetWrist - start;
            if (toTarget.sqrMagnitude < 0.0001f) return;
            Vector3 axis = toTarget.normalized;
            float dist = Mathf.Clamp(toTarget.magnitude, Mathf.Abs(upper - lower) + 0.002f, upper + lower - 0.002f);
            float along = (upper * upper - lower * lower + dist * dist) / (2f * dist);
            float perp = Mathf.Sqrt(Mathf.Max(0f, upper * upper - along * along));

            Vector3 pole = Vector3.ProjectOnPlane(poleHint, axis);
            if (pole.sqrMagnitude < 0.0001f) pole = Vector3.Cross(axis, Vector3.up);
            if (pole.sqrMagnitude < 0.0001f) pole = Vector3.right;
            pole.Normalize();

            Vector3 targetElbow = start + axis * along + pole * perp;
            Vector3 finalWrist = start + axis * dist;

            arm.rotation = Quaternion.FromToRotation(elbow.position - start, targetElbow - start) * arm.rotation;
            elbow.rotation = Quaternion.FromToRotation(hand.position - elbow.position, finalWrist - elbow.position) * elbow.rotation;
            arm.localRotation = Quaternion.Slerp(baseArmLocal, arm.localRotation, weight);
            elbow.localRotation = Quaternion.Slerp(baseElbowLocal, elbow.localRotation, weight);
        }
    }
}

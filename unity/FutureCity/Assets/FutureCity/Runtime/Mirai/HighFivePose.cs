using UnityEngine;

namespace FutureCity
{
    // Sample after the idle clip. Only the visual root and the three arm bones are
    // overridden; locomotion, network coordinates and equipment stay untouched.
    public sealed class HighFivePose
    {
        public const float Duration = 1.9f;
        public const float Impact = .86f;
        readonly Transform body, arm, elbow, hand, middle, index, pinky;
        Vector3 basePosition;
        Quaternion baseRotation, armRotation, elbowRotation, handRotation;
        bool applied;

        public HighFivePose(Transform visual)
        {
            body = visual;
            if (!body) return;
            foreach (var bone in body.GetComponentsInChildren<Transform>())
            {
                if (bone.name != "RightArm") continue;
                arm = bone;
                elbow = arm.Find("RightForeArm");
                hand = elbow ? elbow.Find("RightHand") : null;
                if (!hand) continue;
                middle = hand.Find("RightHandMiddle1");
                index = hand.Find("RightHandIndex1");
                pinky = hand.Find("RightHandPinky1");
                if (Ready) break;
            }
        }

        public bool Ready => body && arm && elbow && hand && middle && index && pinky && hand.gameObject.activeInHierarchy;
        public Vector3 Palm => Vector3.Lerp(hand.position, middle.position, .63f);
        public Vector3 Normal => Vector3.Cross(middle.position - hand.position, index.position - pinky.position).normalized;
        float Reach => Vector3.Distance(arm.position, elbow.position) + Vector3.Distance(elbow.position, hand.position);

        static float Ease(float a, float b, float time) => Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(a, b, time));

        void Face(Vector3 direction, Vector3 spot, float time)
        {
            basePosition = body.localPosition;
            baseRotation = body.localRotation;
            armRotation = arm.localRotation;
            elbowRotation = elbow.localRotation;
            handRotation = hand.localRotation;
            applied = true;
            spot.y = body.position.y;
            float turn = Ease(0, .38f, time) * (1f - Ease(1.48f, Duration, time));
            float step = Ease(.10f, .56f, time) * (1f - Ease(1.30f, Duration, time));
            body.rotation = Quaternion.Slerp(body.rotation, Quaternion.LookRotation(direction), turn);
            body.position = Vector3.Lerp(body.position, spot, step);
        }

        public void Restore()
        {
            if (!applied) return;
            applied = false;
            if (body) { body.localPosition = basePosition; body.localRotation = baseRotation; }
            if (arm) arm.localRotation = armRotation;
            if (elbow) elbow.localRotation = elbowRotation;
            if (hand) hand.localRotation = handRotation;
        }

        public static Vector3 Sample(HighFivePose a, HighFivePose b, float time)
        {
            var mid = (a.body.position + b.body.position) * .5f;
            var direction = Vector3.ProjectOnPlane(b.body.position - a.body.position, Vector3.up).normalized;
            if (direction.sqrMagnitude < .5f) direction = Vector3.forward;
            float spacing = Mathf.Min(a.Reach, b.Reach) * .73f;
            a.Face(direction, mid - direction * spacing, time);
            b.Face(-direction, mid + direction * spacing, time);

            var contact = (a.arm.position + b.arm.position) * .5f;
            contact.y = Mathf.Min(a.arm.position.y, b.arm.position.y) + spacing * .72f;
            float weight = Ease(.25f, .72f, time) * (1f - Ease(1.14f, 1.68f, time));
            float strike = Ease(.66f, Impact, time) * (1f - Ease(.97f, 1.20f, time));
            a.ReachFor(contact, direction, weight, strike);
            b.ReachFor(contact, -direction, weight, strike);
            return contact;
        }

        void ReachFor(Vector3 point, Vector3 forward, float weight, float strike)
        {
            if (weight <= 0) return;
            var right = Vector3.Cross(Vector3.up, forward);
            // Use the finger bases to derive the palm plane for each rig, including
            // their different bind rotations. Leave room for the skin on both sides.
            var palmFrame = Quaternion.LookRotation(Normal, middle.position - hand.position);
            var align = Quaternion.LookRotation(forward, Vector3.up) * Quaternion.Inverse(palmFrame);
            var targetHand = align * hand.rotation;
            var wrist = point - forward * .023f - align * (Palm - hand.position)
                      + (right * .16f - forward * .18f - Vector3.up * .06f) * (1f - strike);

            // Two-link IK with an outward elbow pole, no bone stretching.
            var start = arm.position;
            float upper = Vector3.Distance(start, elbow.position);
            float lower = Vector3.Distance(elbow.position, hand.position);
            var axis = (wrist - start).normalized;
            float length = Mathf.Clamp(Vector3.Distance(start, wrist), Mathf.Abs(upper - lower) + .001f, upper + lower - .001f);
            float along = (upper * upper - lower * lower + length * length) / (2f * length);
            var pole = Vector3.ProjectOnPlane(right * .85f - Vector3.up, axis).normalized;
            var targetElbow = start + axis * along + pole * Mathf.Sqrt(Mathf.Max(0, upper * upper - along * along));
            arm.rotation = Quaternion.FromToRotation(elbow.position - start, targetElbow - start) * arm.rotation;
            elbow.rotation = Quaternion.FromToRotation(hand.position - elbow.position, start + axis * length - elbow.position) * elbow.rotation;
            // Carry the twist down the forearm instead of pinching the wrist mesh.
            var forearm = (hand.position - elbow.position).normalized;
            var thumbSide = Vector3.ProjectOnPlane(index.position - pinky.position, forearm);
            var targetSide = Vector3.ProjectOnPlane(-right, forearm);
            float roll = Vector3.SignedAngle(thumbSide, targetSide, forearm);
            elbow.rotation = Quaternion.AngleAxis(roll * .85f, forearm) * elbow.rotation;
            hand.rotation = targetHand;
            arm.localRotation = Quaternion.Slerp(armRotation, arm.localRotation, weight);
            elbow.localRotation = Quaternion.Slerp(elbowRotation, elbow.localRotation, weight);
            hand.localRotation = Quaternion.Slerp(handRotation, hand.localRotation, weight);
        }
    }
}

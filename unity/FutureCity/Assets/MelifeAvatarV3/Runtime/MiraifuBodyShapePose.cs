using UnityEngine;
using UnityEngine.Animations;

namespace MiraifuAvatarPrototype
{
    // Add local clearance to the authored animation without moving its skeleton at rest.
    internal struct MiraifuBodyShapePose : IAnimationJob
    {
        readonly TransformSceneHandle root;
        readonly TransformStreamHandle leftArm, rightArm, leftElbow, rightElbow, leftHand, rightHand;
        readonly TransformStreamHandle leftThigh, rightThigh, leftKnee, rightKnee;
        readonly float leftSide;

        public float fullness, frameFullness, seated, costumeArmRoom, idleArmRelaxation, idleArmStraightening, lapRest;
        public float armSeatScale;

        public MiraifuBodyShapePose(Animator animator, Transform actor)
        {
            var leftUpperArm = animator.GetBoneTransform(HumanBodyBones.LeftUpperArm);
            var rightUpperArm = animator.GetBoneTransform(HumanBodyBones.RightUpperArm);
            leftSide = Mathf.Sign(Vector3.Dot(leftUpperArm.position - rightUpperArm.position, actor.right));
            root = animator.BindSceneTransform(actor);
            leftArm = animator.BindStreamTransform(leftUpperArm);
            rightArm = animator.BindStreamTransform(rightUpperArm);
            leftElbow = animator.BindStreamTransform(animator.GetBoneTransform(HumanBodyBones.LeftLowerArm));
            rightElbow = animator.BindStreamTransform(animator.GetBoneTransform(HumanBodyBones.RightLowerArm));
            leftHand = animator.BindStreamTransform(animator.GetBoneTransform(HumanBodyBones.LeftHand));
            rightHand = animator.BindStreamTransform(animator.GetBoneTransform(HumanBodyBones.RightHand));
            leftThigh = animator.BindStreamTransform(animator.GetBoneTransform(HumanBodyBones.LeftUpperLeg));
            rightThigh = animator.BindStreamTransform(animator.GetBoneTransform(HumanBodyBones.RightUpperLeg));
            leftKnee = animator.BindStreamTransform(animator.GetBoneTransform(HumanBodyBones.LeftLowerLeg));
            rightKnee = animator.BindStreamTransform(animator.GetBoneTransform(HumanBodyBones.RightLowerLeg));
            fullness = frameFullness = seated = costumeArmRoom = idleArmRelaxation = idleArmStraightening = lapRest = 0f;
            armSeatScale = 1f;
        }

        public void ProcessRootMotion(AnimationStream stream) { }

        public void ProcessAnimation(AnimationStream stream)
        {
            if (fullness <= 0f) return;

            var orientation = root.GetRotation(stream);
            float seatBlend = Mathf.SmoothStep(0f, 1f, seated);
            var forward = orientation * Vector3.forward;
            var outward = orientation * Vector3.right * leftSide;
            float seatWeight = fullness * seatBlend;
            // Let the idle arms hang closer to the torso, then restore the full opening as the avatar sits.
            float armAngle = frameFullness * 4.5f - 1.85f * idleArmRelaxation * (1f - seatBlend);
            OpenArm(stream, leftArm, leftElbow, leftHand, forward, outward, armAngle * leftSide, seatWeight * armSeatScale);
            OpenArm(stream, rightArm, rightElbow, rightHand, forward, -outward, -armAngle * leftSide, seatWeight * armSeatScale);
            if (seatBlend <= 0f) return;

            // Open the bent thighs away from the abdomen while keeping the pelvis on the seat.
            var up = orientation * Vector3.up;
            var downAtKnee = Quaternion.AngleAxis(3.5f * seatWeight, orientation * Vector3.right);
            OpenThigh(stream, leftThigh, up, downAtKnee, 6f * seatWeight * leftSide);
            OpenThigh(stream, rightThigh, up, downAtKnee, -6f * seatWeight * leftSide);

            float restWeight = lapRest * seatBlend;
            if (restWeight <= 0f) return;
            RestWrist(stream, leftArm, leftElbow, leftHand, leftThigh, leftKnee, up, forward, outward, restWeight);
            RestWrist(stream, rightArm, rightElbow, rightHand, rightThigh, rightKnee, up, forward, -outward, restWeight);
        }

        void OpenArm(AnimationStream stream, TransformStreamHandle arm, TransformStreamHandle elbow,
            TransformStreamHandle hand, Vector3 forward, Vector3 outward, float angle, float seatWeight)
        {
            Vector3 armOrigin = arm.GetPosition(stream);
            Vector3 authoredElbow = elbow.GetPosition(stream);
            Vector3 upperArm = authoredElbow - armOrigin;
            Vector3 opened = Quaternion.AngleAxis(angle, forward) * upperArm;
            if (seatWeight <= 0f)
            {
                // Keep the authored bend in the sagittal plane while bringing the elbows below the shoulders.
                opened = Vector3.Lerp(opened, Vector3.ProjectOnPlane(opened, outward), idleArmStraightening);
                arm.SetRotation(stream, Quaternion.FromToRotation(upperArm, opened) * arm.GetRotation(stream));
                return;
            }

            // Swing each authored bone directly toward its target so the corrections cannot accumulate elbow roll.
            var authoredElbowRotation = elbow.GetRotation(stream);
            Vector3 wrist = hand.GetPosition(stream);
            Vector3 authoredForearm = wrist - authoredElbow;
            float reach = upperArm.magnitude * seatWeight;
            Vector3 elbowClearance = (outward * (.36f + costumeArmRoom) + forward * (.24f + costumeArmRoom * .4f)) * reach;
            arm.SetRotation(stream, Quaternion.FromToRotation(upperArm, opened + elbowClearance) * arm.GetRotation(stream));

            Vector3 elbowPosition = elbow.GetPosition(stream);
            Vector3 forearm = hand.GetPosition(stream) - elbowPosition;
            Vector3 handTarget = wrist + (outward * (.29f + costumeArmRoom * .5f) + forward * .17f) * reach;
            Vector3 relaxedForearm = Vector3.Lerp(forearm, handTarget - elbowPosition, .52f * seatWeight);
            elbow.SetRotation(stream, Quaternion.FromToRotation(authoredForearm, relaxedForearm) * authoredElbowRotation);
        }

        void RestWrist(AnimationStream stream, TransformStreamHandle arm, TransformStreamHandle elbow,
            TransformStreamHandle hand, TransformStreamHandle thigh, TransformStreamHandle knee,
            Vector3 up, Vector3 forward, Vector3 outward, float weight)
        {
            Vector3 shoulder = arm.GetPosition(stream);
            Vector3 currentElbow = elbow.GetPosition(stream);
            Vector3 wrist = hand.GetPosition(stream);
            Vector3 hip = thigh.GetPosition(stream);
            Vector3 thighAxis = knee.GetPosition(stream) - hip;
            float thighLength = thighAxis.magnitude;
            float outsideThigh = .36f + costumeArmRoom * .30f;
            Vector3 lap = hip + thighAxis * .70f + (up * .47f + outward * outsideThigh) * thighLength;
            Vector3 reach = Vector3.Lerp(wrist, lap, .72f * weight) - shoulder;
            float upper = (currentElbow - shoulder).magnitude;
            float lower = (wrist - currentElbow).magnitude;
            float distance = Mathf.Clamp(reach.magnitude, Mathf.Abs(upper - lower) + .001f, upper + lower - .001f);
            Vector3 direction = reach.normalized;
            float projection = (upper * upper - lower * lower + distance * distance) / (2f * distance);
            float bend = Mathf.Sqrt(Mathf.Max(0f, upper * upper - projection * projection));

            // Solve both bone lengths and keep a little lateral room at the elbow so the sleeve clears the ribs.
            Vector3 oldUpper = currentElbow - shoulder;
            Vector3 pole = Vector3.ProjectOnPlane(oldUpper, direction).normalized;
            Vector3 restPole = Vector3.ProjectOnPlane(outward + up * .09f + forward * .24f, direction).normalized;
            Vector3 upperTarget = direction * projection + Vector3.Slerp(pole, restPole, .62f * weight) * bend;
            arm.SetRotation(stream, Quaternion.FromToRotation(oldUpper, upperTarget) * arm.GetRotation(stream));
            Vector3 correctedElbow = elbow.GetPosition(stream);
            Vector3 wristTarget = shoulder + direction * distance;
            elbow.SetRotation(stream, Quaternion.FromToRotation(hand.GetPosition(stream) - correctedElbow,
                wristTarget - correctedElbow) * elbow.GetRotation(stream));
        }

        static void OpenThigh(AnimationStream stream, TransformStreamHandle thigh, Vector3 up,
            Quaternion lowerKnee, float spread)
        {
            thigh.SetRotation(stream, lowerKnee * Quaternion.AngleAxis(spread, up) * thigh.GetRotation(stream));
        }
    }
}

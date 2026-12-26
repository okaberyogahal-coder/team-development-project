using System;
using System.Collections.Generic;
using UnityEngine;

namespace MiraifuAvatarPrototype
{
    // One deformation in bind space for the skin and every garment, before the existing skinning.
    internal sealed class MiraifuBodyShape : IDisposable
    {
        const float FullnessReference = .80f;
        const float FrameTransition = .04f;
        public const float ClownSeatClearanceScale = 1.5f;

        internal static float FrameFullness(float fullness)
        {
            // Ease into the 180% profile without a change of slope at either end of the transition.
            float remaining = FullnessReference + FrameTransition - fullness;
            if (remaining >= 2f * FrameTransition) return fullness;
            remaining = Mathf.Max(0f, remaining);
            return FullnessReference - remaining * remaining / (4f * FrameTransition);
        }

        internal static float UpperRangeWeight(float fullness) =>
            Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(FullnessReference, 1f, fullness));

        // One unit is a 100-point change from the standard pose, independent of the UI ceiling.
        internal static float ShapeFromPercent(int percent) =>
            (percent - AvatarSettings.StandardBodyShapePercent) / (float)AvatarSettings.StandardBodyShapePercent;

        static readonly HumanBodyBones[] Landmarks =
        {
            HumanBodyBones.Hips, HumanBodyBones.Neck,
            HumanBodyBones.LeftUpperArm, HumanBodyBones.LeftLowerArm, HumanBodyBones.LeftHand,
            HumanBodyBones.LeftUpperLeg, HumanBodyBones.LeftLowerLeg, HumanBodyBones.LeftFoot,
            HumanBodyBones.RightUpperArm, HumanBodyBones.RightLowerArm, HumanBodyBones.RightHand,
            HumanBodyBones.RightUpperLeg, HumanBodyBones.RightLowerLeg, HumanBodyBones.RightFoot,
        };

        readonly Transform[] joints;
        readonly RegionalBodyProfile? regionalProfile;
        readonly Dictionary<SkinnedMeshRenderer, ShapedMesh> meshes = new();

        public MiraifuBodyShape(Animator animator, string modelId)
        {
            joints = Array.ConvertAll(Landmarks, animator.GetBoneTransform);
            regionalProfile = modelId == MiraifuRuntimeAvatar.BodyShapeModelId ? null : RegionalBodyProfile.For(modelId);
        }

        public Mesh Apply(SkinnedMeshRenderer renderer, Mesh source, int percent, string part, bool clownUnderlayer)
        {
            if (percent == AvatarSettings.StandardBodyShapePercent) return source;

            if (!meshes.TryGetValue(renderer, out var instance) || instance.Source != source ||
                instance.ClownUnderlayer != clownUnderlayer)
            {
                var (thighEase, hipEase, shoulderEase) = part switch
                {
                    "pants" => (.22f, 0f, 0f),
                    "outerwear" => (0f, 0f, .032f),
                    "costume0" => (.36f, .10f, .020f),
                    "costume1" => (0f, 0f, .030f),
                    _ => (0f, 0f, 0f),
                };
                var next = new ShapedMesh(source,
                    new Profile(renderer.bones, source, joints, part, thighEase, hipEase, shoulderEase, clownUnderlayer, regionalProfile));
                instance?.Dispose();
                meshes[renderer] = instance = next;
            }

            return instance.Apply(percent);
        }

        public void SetSeatClearance(float weight)
        {
            foreach (var entry in meshes)
                entry.Value.SetSeatClearance(entry.Key, weight);
        }

        public bool MatchesAppliedMesh(SkinnedMeshRenderer renderer, Mesh source) =>
            meshes.TryGetValue(renderer, out var instance) && instance.Source == source && renderer.sharedMesh == instance.Mesh;

        public void Dispose()
        {
            foreach (var mesh in meshes.Values) mesh.Dispose();
            meshes.Clear();
        }

        readonly struct OffsetSample
        {
            public readonly Vector3 frame, volume;

            public OffsetSample(Vector3 frame, Vector3 volume)
            {
                this.frame = frame;
                this.volume = volume;
            }

            public Vector3 At(float frameWeight, float volumeWeight) => frame * frameWeight + volume * volumeWeight;
        }

        // Values are dimensionless: the deformation is evaluated against each rig's own
        // pelvis, collar, shoulder and limb axes. Pairs express either base + waist gain,
        // or fuller/slimmer coefficients for the limbs.
        readonly struct RegionalBodyProfile
        {
            public readonly Vector2 fullWidth, slimWidth, slimDepth, mouseWidth, legScale, shoulderShift, upperArm, forearm;
            public readonly Vector3 fullDepth;

            RegionalBodyProfile(Vector2 fullWidth, Vector2 slimWidth, Vector3 fullDepth, Vector2 slimDepth,
                Vector2 mouseWidth, Vector2 legScale, Vector2 shoulderShift, Vector2 upperArm, Vector2 forearm)
            {
                this.fullWidth = fullWidth;
                this.slimWidth = slimWidth;
                this.fullDepth = fullDepth;
                this.slimDepth = slimDepth;
                this.mouseWidth = mouseWidth;
                this.legScale = legScale;
                this.shoulderShift = shoulderShift;
                this.upperArm = upperArm;
                this.forearm = forearm;
            }

            public static RegionalBodyProfile For(string modelId) => modelId switch
            {
                // The completed young man's profile is retained exactly.
                "young-man" => new RegionalBodyProfile(
                    new(.32f, .34f), new(.38f, .16f), new(.25f, .15f, .40f), new(.44f, .11f),
                    new(.28f, .12f), new(.70f, .72f), new(.42f, .24f), new(.71f, .65f), new(.34f, .47f)),
                // Keep the adult man's broad chest and moderate the depth gain of his existing abdomen.
                "middle-aged-man" => new RegionalBodyProfile(
                    new(.30f, .31f), new(.39f, .17f), new(.23f, .14f, .31f), new(.42f, .14f),
                    new(.27f, .13f), new(.75f, .70f), new(.31f, .19f), new(.66f, .60f), new(.35f, .43f)),
                // Carry the adult woman's fullness toward the waist and upper legs without lifting the shoulder.
                "middle-aged-woman" => new RegionalBodyProfile(
                    new(.29f, .36f), new(.35f, .15f), new(.23f, .16f, .32f), new(.38f, .14f),
                    new(.25f, .13f), new(.81f, .73f), new(.25f, .14f), new(.60f, .56f), new(.32f, .41f)),
                // Preserve the senior man's restrained shoulder line and characteristic back posture.
                "elderly-man" => new RegionalBodyProfile(
                    new(.28f, .29f), new(.33f, .17f), new(.21f, .12f, .28f), new(.37f, .12f),
                    new(.24f, .12f), new(.64f, .65f), new(.21f, .12f), new(.53f, .54f), new(.28f, .38f)),
                // Preserve the senior woman's smaller frame with softer hips and upper arms.
                "elderly-woman" => new RegionalBodyProfile(
                    new(.26f, .32f), new(.31f, .15f), new(.20f, .13f, .29f), new(.35f, .12f),
                    new(.23f, .11f), new(.70f, .68f), new(.18f, .11f), new(.55f, .50f), new(.27f, .36f)),
                _ => throw new ArgumentException($"Unsupported body shape profile: {modelId}"),
            };
        }

        readonly struct Profile
        {
            readonly Vector3 hip, neck;
            readonly Side left, right;
            readonly float torsoLength, halfShoulderWidth, halfHipWidth;
            readonly float thighEase, hipEase, shoulderEase;
            readonly float hem, leftCuff, rightCuff, hemFit;
            readonly bool outerwear, clownSuit, mouseSuit;
            readonly RegionalBodyProfile? regionalProfile;
            public readonly bool ClownUnderlayer;

            public Profile(Transform[] bones, Mesh source, Transform[] joints, string part,
                float thighEase, float hipEase, float shoulderEase, bool clownUnderlayer, RegionalBodyProfile? regionalProfile)
            {
                this.thighEase = thighEase;
                this.hipEase = hipEase;
                this.shoulderEase = shoulderEase;
                this.regionalProfile = regionalProfile;
                ClownUnderlayer = clownUnderlayer;
                var bindPoses = source.bindposes;
                var points = new Vector3[joints.Length];
                for (int i = 0; i < joints.Length; i++)
                {
                    int index = joints[i] == null ? -1 : Array.IndexOf(bones, joints[i]);
                    if (index < 0) throw new InvalidOperationException($"体型補正に必要なボーンがありません: {Landmarks[i]}");
                    points[i] = bindPoses[index].inverse.MultiplyPoint3x4(Vector3.zero);
                }

                hip = points[0];
                neck = points[1];
                torsoLength = neck.y - hip.y;
                var first = new Side(points, 2);
                var second = new Side(points, 8);
                left = first.shoulder.x < second.shoulder.x ? first : second;
                right = first.shoulder.x < second.shoulder.x ? second : first;
                halfShoulderWidth = (right.shoulder.x - left.shoulder.x) * .5f;
                halfHipWidth = (right.thigh.x - left.thigh.x) * .5f;
                outerwear = part == "outerwear";
                clownSuit = part == "costume0";
                mouseSuit = part == "costume1";
                hemFit = outerwear ? 1f : mouseSuit ? .55f : 0f;
                hem = float.PositiveInfinity;
                leftCuff = rightCuff = -1f;
                if (hemFit > 0f)
                {
                    var vertices = source.vertices;
                    foreach (var point in vertices)
                        if (Mathf.Abs(point.x - hip.x) < halfShoulderWidth * 1.4f)
                            hem = Mathf.Min(hem, point.y);
                    if (outerwear)
                    {
                        // Locate each cut from the garment itself. The long sleeves and the tee end at different bones.
                        var weights = source.boneWeights;
                        var armBones = Array.ConvertAll(bones, bone => bone != null &&
                            (bone == joints[2] || bone.IsChildOf(joints[2]) ||
                             bone == joints[8] || bone.IsChildOf(joints[8])));
                        for (int i = 0; i < weights.Length; i++)
                        {
                            var w = weights[i];
                            float armWeight = (armBones[w.boneIndex0] ? w.weight0 : 0f) +
                                (armBones[w.boneIndex1] ? w.weight1 : 0f) +
                                (armBones[w.boneIndex2] ? w.weight2 : 0f) +
                                (armBones[w.boneIndex3] ? w.weight3 : 0f);
                            if (armWeight < .7f) continue;
                            var point = vertices[i];
                            if (point.x < hip.x) leftCuff = Mathf.Max(leftCuff, left.AlongArm(point));
                            else rightCuff = Mathf.Max(rightCuff, right.AlongArm(point));
                        }
                    }
                }
            }

            public OffsetSample Offset(Vector3 point, bool fuller)
            {
                if (point.y >= neck.y) return default;
                if (regionalProfile.HasValue)
                    return new OffsetSample(RegionalOffset(point, fuller, regionalProfile.Value), Vector3.zero);

                float across = point.x - hip.x;
                float rightWeight = Smooth(-halfHipWidth, halfHipWidth, across);
                var legs = Vector3.Lerp(left.LegOffset(point, left.thigh.x - hip.x, fuller, thighEase, out var leftVolume),
                    right.LegOffset(point, right.thigh.x - hip.x, fuller, thighEase, out var rightVolume), rightWeight);

                float torsoHeight = Mathf.InverseLerp(hip.y, neck.y, point.y);
                float distanceFromCenter = Mathf.Abs(across);
                var torso = TorsoOffset(point, across, torsoHeight, distanceFromCenter, fuller);
                float aboveThigh = Smooth(hip.y - torsoLength * .48f, hip.y + torsoLength * .10f, point.y);
                var trunk = Vector3.Lerp(legs, torso, aboveThigh);

                var arm = across < 0f ? left : right;
                float armReach = Mathf.Abs(arm.wrist.x - arm.shoulder.x);
                float fromShoulder = distanceFromCenter - Mathf.Abs(arm.shoulder.x - hip.x);
                float besideTorso = Smooth(-armReach * .23f, armReach * .44f, fromShoulder);
                float belowNeck = 1f - Smooth(.88f, 1f, torsoHeight);
                float shoulderShift = Mathf.Sign(across) * halfShoulderWidth * (fuller ? 1.23f : .07f);
                var armOffset = arm.ArmOffset(point, shoulderShift, torsoLength, fuller,
                    out var nearArm, out var along, out var sleeveRadius);
                // The sleeveless mouse shell follows the trunk; its openings only pick up a little arm shaping.
                float armBlend = besideTorso * nearArm * (mouseSuit ? .34f : 1f);
                if (mouseSuit) armOffset.y = 0f;
                var offset = Vector3.Lerp(trunk, armOffset * belowNeck, armBlend);
                if (fuller)
                {
                    // Bring the back of the waistband forward over a broad band while leaving the seat and chest alone.
                    float lumbar = Smooth(hip.y - torsoLength * .24f, hip.y + torsoLength * .055f, point.y) *
                        (1f - Smooth(hip.y + torsoLength * .22f, hip.y + torsoLength * .52f, point.y));
                    float atBack = 1f - Smooth(hip.z - .09f, hip.z + .025f, point.z);
                    float atWaist = 1f - Smooth(halfHipWidth * 1.55f, halfHipWidth * 2.65f, distanceFromCenter);
                    // The mouse shell already has its own continuous back profile.
                    float lumbarEase = mouseSuit ? .040f : .073f;
                    offset.z += torsoLength * lumbarEase * lumbar * atBack * atWaist;
                }

                if (fuller && shoulderEase > 0f)
                {
                    // Spread sleeve clearance across the shoulder seam and fade it along the upper arm.
                    float capWidth = Smooth(halfShoulderWidth * .45f, halfShoulderWidth * .92f, distanceFromCenter) *
                        (1f - AxisBlend(.12f, .58f, along, out _));
                    float capHeight = Smooth(arm.shoulder.y - torsoLength * .20f,
                        arm.shoulder.y + torsoLength * .06f, point.y) * belowNeck;
                    if (outerwear)
                    {
                        float cuff = across < 0f ? leftCuff : rightCuff;
                        float shortSleeve = 1f - Smooth(.66f, .86f, cuff);
                        capHeight *= 1f - shortSleeve * Smooth(.18f, .45f, along);
                    }
                    var outward = new Vector3(0f, mouseSuit ? 0f : .85f, (point.z - arm.shoulder.z) * 2.4f);
                    offset += outward * (shoulderEase * capWidth * capHeight);
                }
                if (fuller && clownSuit)
                {
                    // Leave fabric under the sleeve where it joins the chest in the seated pose.
                    float innerSleeve = Smooth(.008f, .062f, -sleeveRadius.y);
                    float seam = Smooth(.035f, .15f, along) * (1f - Smooth(.32f, .52f, along));
                    offset += sleeveRadius * (.24f * innerSleeve * seam * armBlend);
                }
                if (hemFit > 0f)
                    offset += GarmentFit(point, across, torsoHeight, along, sleeveRadius, armBlend, fuller);
                var volume = Vector3.zero;
                if (fuller)
                {
                    // Round the crest in depth and soften its outer edge without drawing the inner arm inward.
                    float depthFromShoulder = Mathf.Abs(point.z - arm.shoulder.z);
                    float crown = 1f - Smooth(torsoLength * .06f, torsoLength * .27f, depthFromShoulder);
                    offset.y *= Mathf.Lerp(.50f, 1f, crown);
                    float crest = Smooth(arm.shoulder.y - torsoLength * .045f, arm.shoulder.y + torsoLength * .09f, point.y);
                    offset.x -= Mathf.Sign(across) * halfShoulderWidth * .14f * crest * armBlend * belowNeck;

                    // Add thickness around the upper arm axis, keeping the shoulder cap and elbow in place.
                    float upperArm = Smooth(.12f, .30f, along) * (1f - Smooth(.46f, .72f, along));
                    var armVolume = sleeveRadius * (.18f * upperArm * belowNeck);
                    var legVolume = Vector3.Lerp(leftVolume, rightVolume, rightWeight);
                    var torsoVolume = TorsoVolume(point, across);
                    volume = Vector3.Lerp(Vector3.Lerp(legVolume, torsoVolume, aboveThigh), armVolume, armBlend);

                    // Ease the top of the shoulder down toward the arm. The sleeveless shell keeps its hood and armhole profile.
                    if (!mouseSuit)
                    {
                        float outerShoulder = Smooth(halfShoulderWidth * .46f, halfShoulderWidth * 1.12f, distanceFromCenter);
                        float capHeight = Smooth(arm.shoulder.y - torsoLength * .055f,
                            arm.shoulder.y + torsoLength * .060f, point.y);
                        float capToArm = 1f - AxisBlend(.05f, .40f, along, out _);
                        float shoulder = outerShoulder * capHeight * capToArm * belowNeck * Mathf.Lerp(.50f, 1f, crown);
                        volume -= new Vector3(Mathf.Sign(across) * halfShoulderWidth * .19f, torsoLength * .061f, 0f) * shoulder;
                    }
                }
                return new OffsetSample(offset, volume);
            }

            Vector3 RegionalOffset(Vector3 point, bool fuller, RegionalBodyProfile shape)
            {
                float across = point.x - hip.x;
                float side = Mathf.Abs(across);
                float height = (point.y - hip.y) / torsoLength;
                float belowCollar = 1f - Smooth(.73f, 1f, height);
                float waist = Smooth(-.22f, .18f, height) * (1f - Smooth(.43f, .87f, height));
                float spineDepth = Mathf.Lerp(hip.z, neck.z, height);
                float fromSpine = point.z - spineDepth;

                // A broad abdomen and waist blend into the rib cage. The back follows a
                // shallower curve, and the neckline keeps its original seam.
                Vector2 widthProfile = fuller ? shape.fullWidth : shape.slimWidth;
                float width = widthProfile.x + widthProfile.y * waist;
                float front = Smooth(-.025f, .08f, fromSpine);
                float depth = fuller ? shape.fullDepth.x + waist * Mathf.Lerp(shape.fullDepth.y, shape.fullDepth.z, front)
                    : shape.slimDepth.x + shape.slimDepth.y * waist;
                if (mouseSuit && fuller)
                {
                    // Keep the long, open armhole alongside the arm instead of
                    // widening the entire outer shell across the exposed forearm.
                    width = shape.mouseWidth.x + shape.mouseWidth.y * waist;
                    depth *= .88f;
                }
                var trunk = new Vector3(across * width, 0f, fromSpine * depth) * belowCollar;

                float rightWeight = Smooth(-halfHipWidth, halfHipWidth, across);
                var legs = Vector3.Lerp(left.LegOffset(point, left.thigh.x - hip.x, fuller, 0f, out _),
                    right.LegOffset(point, right.thigh.x - hip.x, fuller, 0f, out _), rightWeight);
                legs *= fuller ? shape.legScale.x : shape.legScale.y;
                trunk = Vector3.Lerp(legs, trunk, Smooth(-.44f, .12f, height));

                // Openings on the sleeveless suit need only follow the shoulder root.
                // Sleeves and exposed skin share the same arm cross-section.
                var arm = across < 0f ? left : right;
                float reach = Mathf.Abs(arm.wrist.x - arm.shoulder.x);
                float fromShoulder = side - Mathf.Abs(arm.shoulder.x - hip.x);
                float armBlend = Smooth(-.18f * reach, .30f * reach, fromShoulder);
                var limb = arm.RegionalArmOffset(point, torsoLength, fuller,
                    Mathf.Sign(across) * halfShoulderWidth * (fuller ? shape.shoulderShift.x : shape.shoulderShift.y), shape, out float nearArm);
                return Vector3.Lerp(trunk, limb * belowCollar, armBlend * nearArm * (mouseSuit && fuller ? .55f : mouseSuit ? .32f : 1f));
            }

            Vector3 TorsoVolume(Vector3 point, float across)
            {
                float height = (point.y - hip.y) / torsoLength;
                float fromSpine = point.z - Mathf.Lerp(hip.z, neck.z, height);
                float lowerTorso = Smooth(-.12f, .18f, height) * (1f - Smooth(.38f, .80f, height));
                float front = Smooth(-.055f, .055f, fromSpine);

                // Spread the added depth from the pelvis to the ribs, applying the same front curve to
                // the body and its fitted garments so the fronts stay in order at the arm openings.
                float depthBand = Smooth(-.24f, .13f, height) * (1f - Smooth(.48f, .89f, height));
                float frontBand = Smooth(.18f, .51f, height) * (1f - Smooth(.74f, .98f, height));
                float frontSurface = Smooth(torsoLength * .08f, torsoLength * .28f, fromSpine);
                float frontEase = mouseSuit ? .064f : .077f;
                float frontDepth = fromSpine * (mouseSuit ? .125f : .146f) * depthBand -
                    torsoLength * frontEase * frontBand * frontSurface;
                if (ClownUnderlayer)
                {
                    // Leave space inside the shaped front panel where the lower ribs move forward in SitIdle.
                    float ribs = Smooth(.35f, .51f, height) * (1f - Smooth(.66f, .82f, height));
                    float flank = Smooth(halfShoulderWidth * .45f, halfShoulderWidth * .79f, Mathf.Abs(across)) *
                        (1f - Smooth(halfShoulderWidth * 1.20f, halfShoulderWidth * 1.76f, Mathf.Abs(across)));
                    float coveredFront = Smooth(torsoLength * .025f, torsoLength * .13f, fromSpine);
                    frontDepth -= torsoLength * .045f * ribs * flank * coveredFront;
                }

                // The mouse shell has a hood above the back panel and a narrower waist below it.
                // Ease the panel between those joins, so the same transition carries into the seated pose.
                float backBand = mouseSuit
                    ? Smooth(.21f, .50f, height) * (1f - Smooth(.74f, 1f, height))
                    : Smooth(.14f, .45f, height) * (1f - Smooth(.67f, .98f, height));
                float backSurface = 1f - Smooth(-torsoLength * .30f, -torsoLength * .09f, fromSpine);
                float backEase = mouseSuit ? .052f : clownSuit ? .035f : .027f;
                float backDepth = fromSpine * (mouseSuit ? .014f : .063f) * depthBand +
                    torsoLength * backEase * backBand * backSurface;
                return new Vector3(across * .105f * lowerTorso, 0f, Mathf.Lerp(backDepth, frontDepth, front));
            }

            Vector3 GarmentFit(Vector3 point, float across, float height, float along, Vector3 sleeveRadius,
                float armBlend, bool fuller)
            {
                float cuff = across < 0f ? leftCuff : rightCuff;
                if (fuller)
                {
                    if (cuff <= 0f) return Vector3.zero;
                    // Trim the flare of a short sleeve. A fitted long sleeve needs room around the upper arm.
                    float shortSleeve = 1f - Smooth(.66f, .86f, cuff);
                    float sleeve = Smooth(.10f, .31f, along) * (1f - Smooth(cuff + .035f, cuff + .18f, along));
                    float capRoom = Smooth(.04f, .18f, along) * (1f - Smooth(.39f, .62f, along));
                    float ease = Mathf.Lerp(.26f * capRoom, -.25f * sleeve, shortSleeve);
                    return sleeveRadius * (ease * armBlend);
                }

                float hemBand = float.IsFinite(hem) ? 1f - Smooth(hem + .024f, hem + .15f, point.y) : 0f;
                float chestPanel = outerwear ? Smooth(.30f, .56f, height) * (1f - Smooth(.72f, .93f, height)) : 0f;
                float torsoFit = (hemBand * .105f * hemFit + chestPanel * .020f) * (1f - armBlend);
                var fit = new Vector3(across, 0f, point.z - Mathf.Lerp(hip.z, neck.z, height)) * torsoFit;
                if (cuff > 0f)
                {
                    float cuffBand = Smooth(cuff - .21f, cuff - .045f, along);
                    fit += sleeveRadius * (.18f * cuffBand * armBlend);
                }
                return fit;
            }

            Vector3 TorsoOffset(Vector3 point, float across, float height, float distanceFromCenter, bool fuller)
            {
                float ribSide = Smooth(halfShoulderWidth * .28f, halfShoulderWidth * .92f, distanceFromCenter);
                float upperChest = Smooth(.44f, .86f, height);
                // Protect the center neckline while letting the outer ribs and the shoulder root move together.
                float collar = Smooth(.56f, .82f, height) * (1f - ribSide);
                float belowNeck = 1f - Smooth(Mathf.Lerp(.75f, .88f, ribSide), 1f, height);
                float depthAxis = Mathf.Lerp(hip.z, neck.z, height);
                float fromSpine = point.z - depthAxis;
                float width;
                float depth;
                float shoulderLift = 0f;

                if (fuller)
                {
                    float waist = Smooth(.05f, .28f, height) * (1f - Smooth(.34f, .55f, height));
                    float hipFold = 1f - Smooth(.02f, .26f, height);
                    float flanks = Smooth(.12f, .28f, height) * (1f - Smooth(.28f, .44f, height));
                    float acrossChest = Smooth(.23f, .74f, height);
                    width = Mathf.Lerp(.88f, Mathf.Lerp(.55f, .83f, ribSide), upperChest) + waist * .08f;
                    width *= Mathf.Lerp(.43f, 1f, acrossChest) *
                        (1f + upperChest * ribSide * .12f + flanks * .09f - hipFold * .08f);
                    width += hipFold * hipEase;

                    // The abdomen and the back have different silhouettes. Use a continuous rear profile
                    // instead of carrying the front waist and hip bands around the back.
                    // Keep one gradual front curve across the chest, with less contrast between center and ribs.
                    float chestRise = AxisBlend(.18f, .94f, height, out _);
                    float front = Mathf.Lerp(.87f, Mathf.Lerp(.64f, .71f, ribSide), chestRise) + waist * .04f;
                    float fold = waist + hipFold - waist * hipFold;
                    float frontToNeck = 1f - Smooth(.66f, 1f, height);
                    front = (front * (1f - fold * .08f) + hipFold * hipEase * 1.2f) * frontToNeck;
                    float back = Mathf.Lerp(.66f, .49f, Smooth(.08f, .92f, height)) + hipFold * hipEase;
                    back *= 1f - Smooth(.62f, 1f, height);
                    depth = Mathf.Lerp(back, front, Smooth(-.055f, .055f, fromSpine));
                    shoulderLift = torsoLength * .061f * ribSide * Smooth(.66f, .91f, height);
                }
                else
                {
                    // Continue the contraction through the ribs; only protect the actual front neckline.
                    float ribHeight = Smooth(.25f, .87f, height);
                    width = Mathf.Lerp(.52f, .56f, ribHeight) * Mathf.Lerp(.92f, 1.06f, ribSide);
                    // Ease the front contraction across the ribs without filling out the sides or waist.
                    float ribTransition = Smooth(.30f, .57f, height) * (1f - Smooth(.74f, .98f, height));
                    float front = Smooth(.02f, .105f, fromSpine);
                    depth = (Mathf.Lerp(.79f, .75f, ribHeight) - ribTransition * front * .10f) * belowNeck;
                    collar = Smooth(.76f, .96f, height) * (1f - ribSide) * Smooth(-.015f, .08f, fromSpine);
                }

                if (mouseSuit || (clownSuit && !fuller))
                {
                    // The costumes are a shell around the torso. Carry one section profile to the waist
                    // and ease it into the collar instead of wrapping each body contour into the fabric.
                    float fade = 1f - Smooth(.64f, 1f, height);
                    float ribs = Smooth(.20f, .82f, height);
                    float frontSide = Smooth(-.075f, .075f, fromSpine);
                    if (fuller)
                    {
                        // Ease the mid-back toward both the waist and the hood. Leave some fullness just
                        // below the hood so the back does not dip in and then bulge out again.
                        float back = Mathf.Lerp(.25f, .055f, AxisBlend(.12f, .87f, height, out _)) *
                            (1f - Smooth(.83f, 1f, height));
                        float front = Mathf.Lerp(.53f, .39f, AxisBlend(.16f, .91f, height, out _)) *
                            (1f - Smooth(.56f, 1f, height));
                        depth = Mathf.Lerp(back, front, frontSide);
                        // The hood joins the shell above this band. Avoid an elevated sleeve cap at the join.
                        float hoodJoin = 1f - Smooth(.72f, 1f, height);
                        return new Vector3(across * width * hoodJoin * (1f - collar * .86f), 0f, fromSpine * depth);
                    }

                    float backSlim = Mathf.Lerp(.60f, .51f, ribs);
                    float frontSlim = Mathf.Lerp(.63f, .55f, ribs);
                    depth = Mathf.Lerp(backSlim, frontSlim, frontSide) * fade;
                    return new Vector3(across * Mathf.Lerp(.50f, .46f, ribs) * fade, 0f, fromSpine * depth);
                }

                return new Vector3(across * width * belowNeck, shoulderLift * belowNeck, fromSpine * depth) *
                    (1f - collar * .86f);
            }

            public Vector3 SeatClearanceOffset(Vector3 point)
            {
                // The front of the thigh rotates upwards into the lower abdomen in SitIdle.
                // Leave room at that fold without changing the seated support patch or backrest contact.
                float height = (point.y - hip.y) / torsoLength;
                float front = Smooth(hip.z - .008f, hip.z + .108f, point.z);
                float center = 1f - Smooth(halfHipWidth * 1.55f, halfHipWidth * 2.65f, Mathf.Abs(point.x - hip.x));
                float belly = Smooth(-.10f, .14f, height) * (1f - Smooth(.38f, .69f, height)) * center * front;
                float thigh = Smooth(-.52f, -.26f, height) * (1f - Smooth(-.09f, .035f, height)) * center * front;
                return new Vector3(0f, belly * .075f, -belly * .076f - thigh * .033f);
            }

            static float Smooth(float from, float to, float value)
            {
                float t = Mathf.InverseLerp(from, to, value);
                return t * t * (3f - 2f * t);
            }

            static float AxisBlend(float from, float to, float value, out float slope)
            {
                float t = Mathf.InverseLerp(from, to, value);
                float rest = 1f - t;
                slope = 30f * t * t * rest * rest / (to - from);
                return t * t * t * (10f + t * (-15f + 6f * t));
            }

            readonly struct Side
            {
                public readonly Vector3 shoulder, wrist, thigh;
                readonly Vector3 knee, ankle, armAxis, elbowFromAxis, armFront;
                readonly float armLengthSquared, elbowAlong;

                public Side(Vector3[] points, int start)
                {
                    shoulder = points[start];
                    var elbow = points[start + 1];
                    wrist = points[start + 2];
                    thigh = points[start + 3];
                    knee = points[start + 4];
                    ankle = points[start + 5];
                    armAxis = wrist - shoulder;
                    armLengthSquared = armAxis.sqrMagnitude;
                    armFront = Vector3.ProjectOnPlane(Vector3.forward, armAxis).normalized;
                    elbowAlong = Vector3.Dot(elbow - shoulder, armAxis) / armLengthSquared;
                    elbowFromAxis = elbow - (shoulder + armAxis * elbowAlong);
                }

                public Vector3 LegOffset(Vector3 point, float hipFromCenter, bool fuller, float thighEase,
                    out Vector3 volume)
                {
                    Vector3 axis = point.y >= knee.y
                        ? Vector3.Lerp(knee, thigh, Mathf.InverseLerp(knee.y, thigh.y, point.y))
                        : Vector3.Lerp(ankle, knee, Mathf.InverseLerp(ankle.y, knee.y, point.y));
                    // Keep the sole and the existing foot-placement reference stable.
                    float aboveFoot = Smooth(ankle.y, Mathf.Lerp(ankle.y, knee.y, .37f), point.y);
                    float acrossLeg = point.x - axis.x;
                    float alongThigh = Mathf.InverseLerp(knee.y, thigh.y, point.y);
                    // Carry the pelvis width into the top of the thigh, then taper towards the knee.
                    float upperLeg = Smooth(.08f, 1f, alongThigh);
                    float hipShift = hipFromCenter * (fuller ? .30f : .16f) * upperLeg;
                    float width = .86f;
                    float depth = .88f;
                    volume = Vector3.zero;
                    if (fuller)
                    {
                        float thighLength = thigh.y - knee.y;
                        float outerThigh = Smooth(-thighLength * .18f, thighLength * .18f,
                            acrossLeg * Mathf.Sign(hipFromCenter));
                        width = Mathf.Lerp(width, Mathf.Lerp(.79f, .93f, outerThigh), upperLeg);
                        depth = Mathf.Lerp(depth, .92f, upperLeg);
                        // Allow the bent thigh to move inside the garment without expanding its waistband.
                        float ease = thighEase * Smooth(.08f, .34f, alongThigh) * (1f - Smooth(.79f, 1f, alongThigh));
                        width += ease * Mathf.Lerp(.32f, 1f, outerThigh);
                        depth += ease * 1.1f;
                        float thighVolume = Smooth(.10f, .42f, alongThigh);
                        volume = new Vector3(acrossLeg * .155f, 0f, (point.z - axis.z) * .14f) * thighVolume;
                    }
                    return new Vector3(acrossLeg * width + hipShift, 0f, (point.z - axis.z) * depth) * aboveFoot;
                }

                public float AlongArm(Vector3 point) => Vector3.Dot(point - shoulder, armAxis) / armLengthSquared;

                public Vector3 RegionalArmOffset(Vector3 point, float torsoLength, bool fuller,
                    float shoulderShift, RegionalBodyProfile shape, out float nearArm)
                {
                    float along = AlongArm(point);
                    ArmFrame(along, out var axis, out var tangent);
                    along += Mathf.Clamp(Vector3.Dot(point - axis, tangent) / tangent.sqrMagnitude, -.10f, .10f);
                    ArmFrame(along, out axis, out tangent);
                    nearArm = Smooth(axis.y - torsoLength * .34f, axis.y - torsoLength * .14f, point.y);
                    var radius = Vector3.ProjectOnPlane(point - axis, tangent);
                    float shoulder = (1f - Smooth(.14f, .57f, along)) * shoulderShift;
                    float upperArm = Smooth(-.05f, .28f, along) * (1f - Smooth(.45f, .73f, along));
                    float forearm = Smooth(.40f, .66f, along) * (1f - Smooth(.75f, .97f, along));
                    float thickness = upperArm * (fuller ? shape.upperArm.x : shape.upperArm.y) +
                        forearm * (fuller ? shape.forearm.x : shape.forearm.y);
                    Vector3 depthAxis = Quaternion.FromToRotation(armAxis, tangent) * armFront;
                    radius -= Vector3.Project(radius, depthAxis) * .25f;
                    return Vector3.right * shoulder + radius * thickness;
                }

                public Vector3 ArmOffset(Vector3 point, float shoulderShift, float torsoLength, bool fuller,
                    out float nearArm, out float along, out Vector3 radius)
                {
                    along = AlongArm(point);
                    ArmFrame(along, out var axis, out var tangent);
                    if (fuller)
                    {
                        // Resolve the nearby section on the curved arm before expanding the radius.
                        float correction = Vector3.Dot(point - axis, tangent) / tangent.sqrMagnitude;
                        along += Mathf.Clamp(correction, -.10f, .10f);
                        ArmFrame(along, out axis, out tangent);
                    }
                    radius = Vector3.ProjectOnPlane(point - axis, tangent);

                    nearArm = Smooth(axis.y - torsoLength * .37f, axis.y - torsoLength * .16f, point.y);
                    // Keep the upper arm clear of the torso as the narrower shoulder tapers toward the elbow.
                    float shift = shoulderShift * (1f - (fuller
                        ? AxisBlend(.09f, .68f, along, out _)
                        : Smooth(.13f, .95f, along)));
                    float thickness;
                    float beforeWrist;
                    if (fuller)
                    {
                        // Change the limb in its own cross-section, with a smaller front-to-back expansion.
                        // Transport the same section frame along the curve without adding a roll.
                        Vector3 frontAxis = Quaternion.FromToRotation(armAxis, tangent) * armFront;
                        Vector3 depth = Vector3.Project(radius, frontAxis);
                        radius -= depth * .39f;
                        float upperArm = Smooth(.21f, .34f, along) * (1f - Smooth(.48f, .69f, along));
                        thickness = Mathf.Lerp(.93f, 1.13f, Smooth(.05f, .58f, along)) + upperArm * .11f;
                        float wrist = Smooth(.55f, 1f, along);
                        beforeWrist = 1f - wrist * wrist;
                    }
                    else
                    {
                        thickness = Mathf.Lerp(.49f, .63f, Smooth(.02f, .73f, along));
                        beforeWrist = 1f - Smooth(.64f, 1f, along);
                    }

                    // Let the shoulder settle into the upper arm over the same broad span as its width.
                    float shoulderLift = fuller ? torsoLength * .055f *
                        (1f - AxisBlend(.015f, .61f, along, out _)) : 0f;
                    return new Vector3(shift, shoulderLift, 0f) + radius * (thickness * beforeWrist);
                }

                void ArmFrame(float along, out Vector3 axis, out Vector3 tangent)
                {
                    float rise = AxisBlend(0f, elbowAlong, along, out var incoming);
                    float fall = 1f - AxisBlend(elbowAlong, 1f, along, out var outgoing);
                    axis = shoulder + armAxis * along + elbowFromAxis * (rise * fall);
                    tangent = armAxis + elbowFromAxis * (incoming * fall - rise * outgoing);
                }
            }
        }

        sealed class ShapedMesh : IDisposable
        {
            const float Step = .0005f;
            readonly Mesh mesh;
            readonly Profile profile;
            readonly Vector3[] original, normals, positions, lighting;
            readonly OffsetSample[] offsets, dx, dy, dz;
            readonly Vector4[] tangents, directions;
            readonly int seatClearanceIndex;
            int appliedPercent = AvatarSettings.StandardBodyShapePercent;

            public Mesh Source { get; }
            public Mesh Mesh => mesh;
            public bool ClownUnderlayer => profile.ClownUnderlayer;

            public ShapedMesh(Mesh source, Profile profile)
            {
                Source = source;
                this.profile = profile;
                original = source.vertices;
                normals = source.normals;
                tangents = source.tangents;
                int count = original.Length;
                offsets = new OffsetSample[count];
                dx = new OffsetSample[count];
                dy = new OffsetSample[count];
                dz = new OffsetSample[count];
                positions = new Vector3[count];
                lighting = new Vector3[normals.Length];
                directions = new Vector4[tangents.Length];

                mesh = UnityEngine.Object.Instantiate(source);
                mesh.name = source.name + " (Body Shape)";
                mesh.hideFlags = HideFlags.DontSave;
                mesh.MarkDynamic();

                var seatOffsets = Array.ConvertAll(original, point => profile.SeatClearanceOffset(point));
                if (Array.Exists(seatOffsets, offset => offset != Vector3.zero))
                {
                    var zero = new Vector3[count];
                    seatClearanceIndex = mesh.blendShapeCount;
                    mesh.AddBlendShapeFrame("MiraifuSeatedClearance", 100f, seatOffsets, zero, zero);
                    // The clown suit needs more room at the fold. Apply the same profile to fabric and skin.
                    var costumeOffsets = Array.ConvertAll(seatOffsets, offset => offset * ClownSeatClearanceScale);
                    mesh.AddBlendShapeFrame("MiraifuSeatedClearance", 100f * ClownSeatClearanceScale, costumeOffsets, zero, zero);
                }
                else seatClearanceIndex = -1;
            }

            public void SetSeatClearance(SkinnedMeshRenderer renderer, float weight)
            {
                if (seatClearanceIndex >= 0 && renderer.sharedMesh == mesh)
                    renderer.SetBlendShapeWeight(seatClearanceIndex, weight * 100f);
            }

            void SampleProfile(bool fuller)
            {
                for (int i = 0; i < original.Length; i++)
                {
                    var point = original[i];
                    offsets[i] = profile.Offset(point, fuller);
                    dx[i] = OffsetSlope(point, Vector3.right * Step, fuller);
                    dy[i] = OffsetSlope(point, Vector3.up * Step, fuller);
                    dz[i] = OffsetSlope(point, Vector3.forward * Step, fuller);
                }
            }

            OffsetSample OffsetSlope(Vector3 point, Vector3 step, bool fuller)
            {
                var next = profile.Offset(point + step, fuller);
                var previous = profile.Offset(point - step, fuller);
                return new OffsetSample((next.frame - previous.frame) / (2f * Step),
                    (next.volume - previous.volume) / (2f * Step));
            }

            public Mesh Apply(int percent)
            {
                if (appliedPercent == percent) return mesh;
                const int standard = AvatarSettings.StandardBodyShapePercent;
                bool fuller = percent > standard;
                if (appliedPercent == standard || (appliedPercent > standard) != fuller)
                    SampleProfile(fuller);

                float shape = ShapeFromPercent(percent);
                float frame = FrameFullness(shape);
                float frameWeight = frame * (.50f + .06f * frame);
                float volumeWeight = UpperRangeWeight(shape);
                for (int i = 0; i < positions.Length; i++)
                {
                    positions[i] = original[i] + offsets[i].At(frameWeight, volumeWeight);
                    var x = Vector3.right + dx[i].At(frameWeight, volumeWeight);
                    var y = Vector3.up + dy[i].At(frameWeight, volumeWeight);
                    var z = Vector3.forward + dz[i].At(frameWeight, volumeWeight);
                    // Preserve the authored lighting across duplicated vertices and UV seams.
                    if (i < lighting.Length)
                    {
                        var normal = normals[i];
                        lighting[i] = (Vector3.Cross(y, z) * normal.x + Vector3.Cross(z, x) * normal.y +
                            Vector3.Cross(x, y) * normal.z).normalized;
                    }
                    if (i < directions.Length)
                    {
                        var tangent = tangents[i];
                        var direction = x * tangent.x + y * tangent.y + z * tangent.z;
                        if (i < lighting.Length) direction = Vector3.ProjectOnPlane(direction, lighting[i]);
                        direction.Normalize();
                        directions[i] = new Vector4(direction.x, direction.y, direction.z, tangent.w);
                    }
                }

                mesh.SetVertices(positions);
                if (lighting.Length != 0) mesh.SetNormals(lighting);
                if (directions.Length != 0) mesh.SetTangents(directions);
                mesh.RecalculateBounds();
                appliedPercent = percent;
                return mesh;
            }

            public void Dispose()
            {
                if (Application.isPlaying) UnityEngine.Object.Destroy(mesh);
                else UnityEngine.Object.DestroyImmediate(mesh);
            }
        }
    }
}

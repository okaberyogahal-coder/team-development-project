using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.Animations;
using UnityEngine.Playables;
namespace MiraifuAvatarPrototype
{
    public enum AvatarMotion { Idle, Walk, Jump, Sit }
    public sealed class MiraifuRuntimeAvatar : MonoBehaviour
    {
        public const string BodyShapeModelId = "young-woman";
        public const string YoungManBodyShapeModelId = "young-man";
        public static bool SupportsBodyShape(string modelId) => modelId is BodyShapeModelId or YoungManBodyShapeModelId
            or "middle-aged-man" or "middle-aged-woman" or "elderly-man" or "elderly-woman";
        public MiraifuRuntimeAvatarModel model;
        MiraifuBodyShape bodyShape;
        AvatarSettings current;public AvatarSettings Current=>current?.Copy();
        public AvatarMotion Motion {get;private set;}
        public float MotionTime=>graph.IsValid()?(float)playable.GetTime():0;
        readonly Dictionary<string,SkinnedMeshRenderer> renderers=new Dictionary<string,SkinnedMeshRenderer>();PlayableGraph graph;AnimationClipPlayable playable;Animator animator;
        AnimationMixerPlayable seatMixer;bool mixingSeat;
        AnimationScriptPlayable bodyShapePose;
        MiraifuSeatFootPlacement seatFeet;
        Transform leftFoot, rightFoot;
        Vector3 leftSole, rightSole;
        Transform leftThigh, rightThigh, leftKnee, rightKnee;
        Vector3 seatSupport, seatShins, seatLowerBack, seatUpperBack;
        bool hasSeatShape;
        float seatBlendWeight;
        public void Initialize(AvatarSettings settings,AvatarMotion motion=AvatarMotion.Idle)
        {
            model.Validate();renderers.Clear();
            foreach(var p in model.parts)foreach(string path in p.paths)
            {var t=string.IsNullOrEmpty(path)?transform:transform.Find(path);if(t==null||!t.TryGetComponent<SkinnedMeshRenderer>(out var r))throw new InvalidOperationException("Rendererが見つかりません: "+path);renderers[path]=r;}
            animator=GetComponentInChildren<Animator>();if(animator==null)throw new InvalidOperationException("Animatorがありません。");
            animator.enabled=true;animator.applyRootMotion=false;animator.cullingMode=AnimatorCullingMode.AlwaysAnimate;animator.Rebind();Apply(settings);GroundNeutral();CaptureSoles();SetMotion(motion);
            if (animator.isHuman)
            {
                leftThigh = animator.GetBoneTransform(HumanBodyBones.LeftUpperLeg);
                rightThigh = animator.GetBoneTransform(HumanBodyBones.RightUpperLeg);
                leftKnee = animator.GetBoneTransform(HumanBodyBones.LeftLowerLeg);
                rightKnee = animator.GetBoneTransform(HumanBodyBones.RightLowerLeg);
            }
        }
        void Start(){if(current==null&&model!=null)Initialize(model.defaults);}
        // The close camera can hide the actor. Recreate playback when it becomes visible again.
        void OnEnable(){if(current!=null&&model!=null&&!graph.IsValid())SetMotion(Motion);}
        void GroundNeutral()
        {
            float floor=transform.parent==null?0:transform.parent.position.y,min=float.PositiveInfinity;var mesh=new Mesh();
            try{foreach(var r in renderers.Values.Where(r=>r.enabled)){r.BakeMesh(mesh);foreach(var v in mesh.vertices)min=Mathf.Min(min,r.transform.TransformPoint(v).y);}}
            finally{Remove(mesh);}
            if(!float.IsInfinity(min))transform.position+=Vector3.up*(floor-min);
        }
        void CaptureSoles()
        {
            if (!animator.isHuman) return;
            leftFoot = animator.GetBoneTransform(HumanBodyBones.LeftFoot);
            rightFoot = animator.GetBoneTransform(HumanBodyBones.RightFoot);
            if (leftFoot == null || rightFoot == null) return;

            var shoes = PartRenderer("shoes");
            var mesh = new Mesh();
            float leftY = float.PositiveInfinity, rightY = float.PositiveInfinity;
            try
            {
                shoes.BakeMesh(mesh, true);
                foreach (var vertex in mesh.vertices)
                {
                    var point = shoes.transform.TransformPoint(vertex);
                    if ((point - leftFoot.position).sqrMagnitude < (point - rightFoot.position).sqrMagnitude)
                    {
                        if (point.y < leftY) { leftY = point.y; leftSole = leftFoot.InverseTransformPoint(point); }
                    }
                    else if (point.y < rightY) { rightY = point.y; rightSole = rightFoot.InverseTransformPoint(point); }
                }
            }
            finally { Remove(mesh); }

            if (float.IsFinite(leftY) && float.IsFinite(rightY))
            {
                seatFeet = animator.GetComponent<MiraifuSeatFootPlacement>();
                if (seatFeet == null) seatFeet = animator.gameObject.AddComponent<MiraifuSeatFootPlacement>();
            }
        }

        // Apply the correction after the walker has placed the hips on the seat.
        public void PlantSeatedFeet(float floorY, float weight)
        {
            if (!mixingSeat || !graph.IsValid() || seatFeet == null || weight <= 0f) return;
            // Let feet hang when the seat is higher than the natural leg reach.
            float leftLift = Mathf.Clamp(floorY - leftFoot.TransformPoint(leftSole).y, 0f, .18f);
            float rightLift = Mathf.Clamp(floorY - rightFoot.TransformPoint(rightSole).y, 0f, .18f);
            if (leftLift > .002f || rightLift > .002f)
                seatFeet.Solve(leftFoot.position + Vector3.up * leftLift,
                    rightFoot.position + Vector3.up * rightLift, weight, graph);
        }

        public bool TryGetHipPosition(out Vector3 hip)
        {
            hip = default;
            if (leftThigh == null || rightThigh == null) return false;
            hip = (leftThigh.position + rightThigh.position) * 0.5f;
            return true;
        }

        public bool TryGetSeatShape(float weight, out Vector3 hip, out Vector3 support, out Vector3 shins,
            out Vector3 lowerBack, out Vector3 upperBack)
        {
            support = shins = lowerBack = upperBack = default;
            if (!TryGetHipPosition(out hip) || leftKnee == null || rightKnee == null) return false;
            if (!hasSeatShape)
            {
                SetSeatBlend(1f);
                CaptureSeatShape();
                SetSeatBlend(weight);
                TryGetHipPosition(out hip);
            }
            support = hip + transform.TransformVector(seatSupport);
            shins = hip + transform.TransformVector(seatShins);
            lowerBack = hip + transform.TransformVector(seatLowerBack);
            upperBack = hip + transform.TransformVector(seatUpperBack);
            return true;
        }

        void CaptureSeatShape()
        {
            TryGetHipPosition(out var worldHip);
            Vector3 hip = transform.InverseTransformPoint(worldHip);
            Vector3 left = transform.InverseTransformPoint(leftKnee.position);
            Vector3 right = transform.InverseTransformPoint(rightKnee.position);
            Vector3 knee = (left.z < right.z ? left : right) - hip;
            seatShins = knee + Vector3.back * .055f;
            seatSupport = new Vector3(0f, float.PositiveInfinity, 0f);
            seatLowerBack = new Vector3(0f, .10f, -.08f);
            seatUpperBack = new Vector3(0f, .28f, -.08f);

            // Sample the posed, visible clothes and body once per appearance in avatar space.
            var mesh = new Mesh();
            try
            {
                foreach (var part in model.parts)
                {
                    if (part.key == "face" || part.key == "hair" || part.key == "shoes") continue;
                    foreach (string path in part.paths)
                    {
                        var renderer = renderers[path];
                        if (!renderer.enabled) continue;
                        renderer.BakeMesh(mesh, true);
                        var toHip = transform.worldToLocalMatrix * renderer.transform.localToWorldMatrix;
                        foreach (var vertex in mesh.vertices)
                        {
                            Vector3 p = toHip.MultiplyPoint3x4(vertex) - hip;
                            if (Mathf.Abs(p.x) < .24f && p.z > -.24f && p.z < .13f &&
                                p.y > -.22f && p.y < .04f && p.y < seatSupport.y)
                                seatSupport = p;
                            if (Mathf.Abs(p.x) < .30f && p.y < knee.y - .10f && p.y > knee.y - .22f &&
                                p.z > knee.z - .15f && p.z < seatShins.z)
                                seatShins = p;
                            if (Mathf.Abs(p.x) >= .34f || p.y < .025f || p.y > .48f) continue;
                            if (p.y < .22f && p.z < seatLowerBack.z) seatLowerBack = p;
                            if (p.y >= .22f && p.z < seatUpperBack.z) seatUpperBack = p;
                        }
                    }
                }
            }
            finally { Remove(mesh); }
            if (!float.IsFinite(seatSupport.y)) seatSupport = Vector3.down * (0.08f * animator.humanScale);
            hasSeatShape = true;
        }

        public void Apply(AvatarSettings settings)
        {
            if(settings==null||settings.modelId!=model.modelId)throw new ArgumentException("モデルIDが一致しません。");settings.Validate();
            // Validate every target before touching any renderer; body and face commit in one call.
            var changes=new List<(string key,SkinnedMeshRenderer r,Mesh mesh,Material[] mats,bool enabled,string color)>();
            foreach(var p in model.parts)
            {
                bool costume=p.key.StartsWith("costume",StringComparison.Ordinal);
                for(int j=0;j<p.paths.Length;j++)
                {
                    int i=costume?j:p.key=="body"||p.key=="face"?settings.expression:p.key=="hair"?settings.hair:p.key=="outerwear"?settings.top:p.key=="pants"?settings.pants:settings.shoes;
                    bool enabled=costume?p.key=="costume"+settings.costume:settings.costume<0||p.key=="body"||p.key=="face"||settings.costume==1&&(p.key=="pants"||p.key=="shoes");
                    if(!renderers.TryGetValue(p.paths[j],out var r)||p.meshes[i]==null||p.meshes[i].bindposes.Length!=r.bones.Length)throw new InvalidOperationException("スキニング参照が一致しません: "+p.key);
                    string color=p.key=="body"?settings.skinColor:p.key=="hair"?settings.hairColor:null;
                    changes.Add((p.key,r,p.meshes[i],p.materials[i].values,enabled,color));
                }
            }
            if (SupportsBodyShape(model.modelId) && settings.BodyShapePercent != AvatarSettings.StandardBodyShapePercent)
                bodyShape ??= new MiraifuBodyShape(animator, model.modelId);

            foreach(var c in changes)
            {
                var mesh = c.mesh;
                if (bodyShape != null && c.enabled && c.key != "face" && c.key != "hair")
                    mesh = bodyShape.Apply(c.r, mesh, settings.BodyShapePercent, c.key,
                        c.key == "body" && settings.costume == 0);
                c.r.sharedMesh=mesh;c.r.sharedMaterials=c.mats;c.r.localBounds=mesh.bounds;c.r.enabled=c.enabled;c.r.updateWhenOffscreen=true;
                c.r.SetPropertyBlock(null);
                if(!string.IsNullOrEmpty(c.color))
                {ColorUtility.TryParseHtmlString(c.color,out var color);var block=new MaterialPropertyBlock();block.SetTexture("_BaseMap",Texture2D.whiteTexture);block.SetTexture("_MainTex",Texture2D.whiteTexture);block.SetColor("_BaseColor",color);block.SetColor("_Color",color);c.r.SetPropertyBlock(block);}
            }
            current=settings.Copy(); // No Animator.Rebind or bone transform edits when switching parts.
            UpdateSeatClearance(seatBlendWeight);
            hasSeatShape = false;
        }
        public SkinnedMeshRenderer PartRenderer(string key,int index=0)=>renderers[model.parts.Single(p=>p.key==key).paths[index]];
        public bool MatchesBodyMesh(Mesh source)
        {
            var renderer = PartRenderer("body");
            if (SupportsBodyShape(model.modelId) && current.BodyShapePercent != AvatarSettings.StandardBodyShapePercent)
                return bodyShape != null && bodyShape.MatchesAppliedMesh(renderer, source);
            return renderer.sharedMesh == source;
        }
        public void SetMotion(AvatarMotion motion)
        {
            if(!Enum.IsDefined(typeof(AvatarMotion),motion))throw new ArgumentOutOfRangeException(nameof(motion));
            AnimationClip clip = motion switch
            {
                AvatarMotion.Walk => model.walk,
                AvatarMotion.Jump => model.jump,
                AvatarMotion.Sit => Resources.Load<AnimationClip>("FutureCityAvatars/SitIdle"),
                _ => model.idle,
            };
            if(graph.IsValid())graph.Destroy();mixingSeat=false;
            Motion = motion;
            UpdateSeatClearance(motion == AvatarMotion.Sit ? 1f : 0f);
            graph=PlayableGraph.Create("Runtime Avatar Prototype");graph.SetTimeUpdateMode(DirectorUpdateMode.GameTime);playable=AnimationClipPlayable.Create(graph,clip);playable.SetApplyFootIK(false);ConnectAnimation(playable);graph.Play();
        }
        // The walker supplies the same weight used for its seat trajectory and pelvis height.
        // Keep both clips in one graph; never rebuild the avatar or its equipment to blend a pose.
        public void SetSeatBlend(float weight)
        {
            if(!mixingSeat||!graph.IsValid())
            {
                if(graph.IsValid())graph.Destroy();
                graph=PlayableGraph.Create("Runtime Avatar Seat Transition");graph.SetTimeUpdateMode(DirectorUpdateMode.GameTime);
                var standing=AnimationClipPlayable.Create(graph,model.idle);standing.SetApplyFootIK(false);standing.SetApplyPlayableIK(seatFeet != null);
                playable=AnimationClipPlayable.Create(graph,Resources.Load<AnimationClip>("FutureCityAvatars/SitIdle"));playable.SetApplyFootIK(false);playable.SetApplyPlayableIK(seatFeet != null);
                seatMixer=AnimationMixerPlayable.Create(graph,2);graph.Connect(standing,0,seatMixer,0);graph.Connect(playable,0,seatMixer,1);
                ConnectAnimation(seatMixer);
                Motion=AvatarMotion.Sit;mixingSeat=true;graph.Play();
            }
            weight=Mathf.Clamp01(weight);seatMixer.SetInputWeight(0,1f-weight);seatMixer.SetInputWeight(1,weight);
            UpdateSeatClearance(weight);
            // Evaluate before the walker reads the thigh joints for seat-height alignment.
            graph.Evaluate(0);
        }
        void ConnectAnimation(Playable source)
        {
            var output = AnimationPlayableOutput.Create(graph, "Avatar", animator);
            if (!SupportsBodyShape(model.modelId))
            {
                output.SetSourcePlayable(source);
                return;
            }

            var pose = new MiraifuBodyShapePose(animator, transform);
            bodyShapePose = AnimationScriptPlayable.Create(graph, pose, 1);
            graph.Connect(source, 0, bodyShapePose, 0);
            bodyShapePose.SetInputWeight(0, 1f);
            output.SetSourcePlayable(bodyShapePose);
            UpdateSeatClearance(seatBlendWeight);
        }

        void UpdateSeatClearance(float weight)
        {
            seatBlendWeight = weight;
            if (bodyShape == null || current == null) return;

            float fullness = Mathf.Max(0f, MiraifuBodyShape.ShapeFromPercent(current.BodyShapePercent));
            if (bodyShapePose.IsValid())
            {
                var pose = bodyShapePose.GetJobData<MiraifuBodyShapePose>();
                pose.fullness = fullness;
                pose.frameFullness = MiraifuBodyShape.FrameFullness(fullness);
                pose.seated = weight;
                pose.lapRest = MiraifuBodyShape.UpperRangeWeight(fullness);
                pose.idleArmRelaxation = Motion is AvatarMotion.Idle or AvatarMotion.Sit ? pose.lapRest : 0f;
                // Leave a little more room at the mouse shell's long, sleeveless arm opening.
                pose.idleArmStraightening = (current.costume == 1 ? .035f : .23f) * pose.idleArmRelaxation;
                float upperRangeRoom = Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(.70f, .84f, fullness));
                pose.costumeArmRoom = current.costume switch
                {
                    0 => .10f + .095f * upperRangeRoom,
                    1 => .08f + .14f * upperRangeRoom,
                    _ => .070f * upperRangeRoom,
                };
                if (model.modelId != BodyShapeModelId)
                {
                    // Each rig keeps its own shoulder position and arm swing. Reserve
                    // enough lateral room for the fuller torso when bending the hips.
                    var (standing, mouse, straighten, seat, lap) = model.modelId switch
                    {
                        "middle-aged-man" => (.42f, .69f, .10f, .55f, .28f),
                        "middle-aged-woman" => (.40f, .71f, .12f, .61f, .30f),
                        "elderly-man" => (.32f, .60f, .08f, .48f, .24f),
                        "elderly-woman" => (.31f, .61f, .09f, .53f, .26f),
                        _ => (.45f, .72f, .12f, .57f, .30f),
                    };
                    pose.frameFullness *= current.costume == 1 ? mouse : standing;
                    pose.idleArmRelaxation = 0f;
                    pose.idleArmStraightening = Motion == AvatarMotion.Idle && current.costume != 1 ? fullness * straighten : 0f;
                    pose.armSeatScale = seat;
                    pose.lapRest = Mathf.SmoothStep(0f, lap, fullness);
                }
                bodyShapePose.SetJobData(pose);
            }
            float clearanceScale = current.costume == 0 ? MiraifuBodyShape.ClownSeatClearanceScale : 1f;
            bodyShape.SetSeatClearance(Mathf.SmoothStep(0f, 1f, weight) * fullness * clearanceScale);
        }

        void LateUpdate()
        {
            if(Motion!=AvatarMotion.Walk||!graph.IsValid())return;
            double length=playable.GetAnimationClip().length;
            double time=playable.GetTime();
            if(length<=0||time<length)return;
            // Preserve the elapsed fraction without modifying the imported animation asset.
            playable.SetTime(time%length);
            playable.SetDone(false);
            graph.Evaluate(0);
        }
        public void SampleMotion(float time){if(graph.IsValid()){playable.SetTime(time);graph.Evaluate(0);}}
        void OnDisable(){if(graph.IsValid())graph.Destroy();}
        void OnDestroy()
        {
            if (graph.IsValid()) graph.Destroy();
            bodyShape?.Dispose();
        }
        static void Remove(UnityEngine.Object value){if(Application.isPlaying)UnityEngine.Object.Destroy(value);else UnityEngine.Object.DestroyImmediate(value);}
    }
}

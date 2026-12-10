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
        static readonly Dictionary<string,float> groundOffsetCache=new Dictionary<string,float>();
        static AnimationClip cachedSitClip;
        static bool sitClipLoaded;
        public MiraifuRuntimeAvatarModel model;
        AvatarSettings current;public AvatarSettings Current=>current?.Copy();
        public AvatarMotion Motion {get;private set;}
        public float MotionTime=>graph.IsValid()?(float)playable.GetTime():0;
        readonly Dictionary<string,SkinnedMeshRenderer> renderers=new Dictionary<string,SkinnedMeshRenderer>();
        PlayableGraph graph;
        AnimationMixerPlayable mixer;
        AnimationClipPlayable playable;
        AnimationClipPlayable previousPlayable;
        float blendWeight = 1f;
        Animator animator;
        const float BlendDuration = 0.14f;
        public void Initialize(AvatarSettings settings,AvatarMotion motion=AvatarMotion.Idle)
        {
            model.Validate();renderers.Clear();
            foreach(var p in model.parts)foreach(string path in p.paths)
            {var t=string.IsNullOrEmpty(path)?transform:transform.Find(path);if(t==null||!t.TryGetComponent<SkinnedMeshRenderer>(out var r))throw new InvalidOperationException("Rendererが見つかりません: "+path);renderers[path]=r;}
            animator=GetComponentInChildren<Animator>();if(animator==null)throw new InvalidOperationException("Animatorがありません。");
            animator.enabled=true;animator.applyRootMotion=false;animator.cullingMode=AnimatorCullingMode.CullUpdateTransforms;animator.Rebind();Apply(settings);GroundNeutral();SetMotion(motion);
        }
        void Start(){if(current==null&&model!=null)Initialize(model.defaults);}
        // The close camera can hide the actor. Recreate playback when it becomes visible again.
        void OnEnable(){if(current!=null&&model!=null&&!graph.IsValid())SetMotion(Motion);}
        void GroundNeutral()
        {
            float floor=transform.parent==null?0:transform.parent.position.y;
            if(model!=null&&groundOffsetCache.TryGetValue(model.modelId,out float cachedOffset))
            {
                transform.position+=Vector3.up*(floor-transform.position.y+cachedOffset);
                return;
            }
            float min=float.PositiveInfinity;var mesh=new Mesh();
            try{foreach(var r in renderers.Values){if(!r.enabled)continue;r.BakeMesh(mesh);var verts=mesh.vertices;for(int i=0;i<verts.Length;i++)min=Mathf.Min(min,r.transform.TransformPoint(verts[i]).y);}}
            finally{Remove(mesh);}
            if(!float.IsInfinity(min))
            {
                float delta=floor-min;
                transform.position+=Vector3.up*delta;
                if(model!=null)groundOffsetCache[model.modelId]=transform.position.y-floor;
            }
        }
        public void Apply(AvatarSettings settings)
        {
            if(settings==null||settings.modelId!=model.modelId)throw new ArgumentException("モデルIDが一致しません。");settings.Validate();
            // Validate every target before touching any renderer; body and face commit in one call.
            var changes=new List<(SkinnedMeshRenderer r,Mesh mesh,Material[] mats,bool enabled,string color,float smoothness)>();
            foreach(var p in model.parts)
            {
                bool costume=p.key.StartsWith("costume",StringComparison.Ordinal);
                for(int j=0;j<p.paths.Length;j++)
                {
                    int i=costume?j:p.key=="body"||p.key=="face"?settings.expression:p.key=="hair"?settings.hair:p.key=="outerwear"?settings.top:p.key=="pants"?settings.pants:settings.shoes;
                    bool enabled=costume?p.key=="costume"+settings.costume:settings.costume<0||p.key=="body"||p.key=="face"||settings.costume==1&&(p.key=="pants"||p.key=="shoes");
                    if(!renderers.TryGetValue(p.paths[j],out var r)||p.meshes[i]==null||p.meshes[i].bindposes.Length!=r.bones.Length)throw new InvalidOperationException("スキニング参照が一致しません: "+p.key);
                    string color=p.key=="body"?settings.skinColor:p.key=="hair"?settings.hairColor:null;
                    float smoothness=p.key=="hair"?0.26f:p.key=="shoes"?0.24f:0.15f;
                    changes.Add((r,p.meshes[i],p.materials[i].values,enabled,color,smoothness));
                }
            }
            foreach(var c in changes)
            {
                var bounds=c.mesh.bounds;
                c.r.sharedMesh=c.mesh;c.r.sharedMaterials=c.mats;c.r.localBounds=new Bounds(bounds.center,bounds.size+Vector3.one*0.6f);c.r.enabled=c.enabled;c.r.updateWhenOffscreen=false;
                var block=new MaterialPropertyBlock();
                block.SetFloat("_Smoothness",c.smoothness);
                if(!string.IsNullOrEmpty(c.color))
                {
                    ColorUtility.TryParseHtmlString(c.color,out var color);
                    block.SetTexture("_BaseMap",Texture2D.whiteTexture);
                    block.SetTexture("_MainTex",Texture2D.whiteTexture);
                    block.SetColor("_BaseColor",color);
                    block.SetColor("_Color",color);
                }
                c.r.SetPropertyBlock(block);
            }
            current=settings.Copy(); // No Animator.Rebind or bone transform edits when switching parts.
        }
        public SkinnedMeshRenderer PartRenderer(string key,int index=0)=>renderers[model.parts.Single(p=>p.key==key).paths[index]];
        static AnimationClip LoadSitClip()
        {
            if(!sitClipLoaded){cachedSitClip=Resources.Load<AnimationClip>("FutureCityAvatars/SitIdle");sitClipLoaded=true;}
            return cachedSitClip;
        }
        AnimationClip ClipFor(AvatarMotion motion)
        {
            return motion switch
            {
                AvatarMotion.Walk => model.walk,
                AvatarMotion.Jump => model.jump,
                AvatarMotion.Sit => LoadSitClip() ?? model.idle,
                _ => model.idle,
            };
        }
        public void SetMotion(AvatarMotion motion)
        {
            if(!Enum.IsDefined(typeof(AvatarMotion),motion))throw new ArgumentOutOfRangeException(nameof(motion));
            var clip=ClipFor(motion);
            if(clip==null)return;
            if(!graph.IsValid())
            {
                Motion=motion;
                graph=PlayableGraph.Create("Runtime Avatar Prototype");
                graph.SetTimeUpdateMode(DirectorUpdateMode.GameTime);
                mixer=AnimationMixerPlayable.Create(graph,2);
                playable=AnimationClipPlayable.Create(graph,clip);
                playable.SetApplyFootIK(false);
                graph.Connect(playable,0,mixer,0);
                mixer.SetInputWeight(0,1f);
                mixer.SetInputWeight(1,0f);
                blendWeight=1f;
                var output=AnimationPlayableOutput.Create(graph,"Avatar",animator);
                output.SetSourcePlayable(mixer);
                graph.Play();
                return;
            }
            if(Motion==motion&&playable.IsValid()&&playable.GetAnimationClip()==clip)return;
            Motion=motion;
            if(previousPlayable.IsValid())
            {
                graph.Disconnect(mixer,1);
                previousPlayable.Destroy();
            }
            graph.Disconnect(mixer,0);
            previousPlayable=playable;
            graph.Connect(previousPlayable,0,mixer,1);
            playable=AnimationClipPlayable.Create(graph,clip);
            playable.SetApplyFootIK(false);
            graph.Connect(playable,0,mixer,0);
            blendWeight=0f;
            mixer.SetInputWeight(0,0f);
            mixer.SetInputWeight(1,1f);
        }
        static void LoopClipIfNeeded(AnimationClipPlayable clipPlayable)
        {
            if(!clipPlayable.IsValid())return;
            var clip=clipPlayable.GetAnimationClip();
            if(clip==null||clip.isLooping)return;
            double length=clip.length;
            double time=clipPlayable.GetTime();
            if(length<=0||time<length)return;
            clipPlayable.SetTime(time%length);
            clipPlayable.SetDone(false);
        }
        void LateUpdate()
        {
            if(!graph.IsValid())return;
            bool dirty=false;
            if(blendWeight<1f&&previousPlayable.IsValid())
            {
                blendWeight=Mathf.MoveTowards(blendWeight,1f,Time.deltaTime/BlendDuration);
                mixer.SetInputWeight(0,blendWeight);
                mixer.SetInputWeight(1,1f-blendWeight);
                LoopClipIfNeeded(previousPlayable);
                if(blendWeight>=1f)
                {
                    graph.Disconnect(mixer,1);
                    previousPlayable.Destroy();
                }
                dirty=true;
            }
            if(playable.IsValid())
            {
                var clip=playable.GetAnimationClip();
                if(clip!=null&&!clip.isLooping&&clip.length>0&&playable.GetTime()>=clip.length)
                {
                    LoopClipIfNeeded(playable);
                    dirty=true;
                }
            }
            if(dirty)graph.Evaluate(0);
        }
        public void SampleMotion(float time)
        {
            if(!graph.IsValid()||!playable.IsValid())return;
            if(previousPlayable.IsValid()){graph.Disconnect(mixer,1);previousPlayable.Destroy();}
            blendWeight=1f;
            mixer.SetInputWeight(0,1f);
            mixer.SetInputWeight(1,0f);
            playable.SetTime(time);
            graph.Evaluate(0);
        }
        void OnDisable(){if(graph.IsValid())graph.Destroy();}
        void OnDestroy(){if(graph.IsValid())graph.Destroy();}
        static void Remove(UnityEngine.Object value){if(Application.isPlaying)UnityEngine.Object.Destroy(value);else UnityEngine.Object.DestroyImmediate(value);}
    }
}

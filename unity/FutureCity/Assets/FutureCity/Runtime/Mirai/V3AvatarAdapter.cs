using System;
using UnityEngine;
using Melife.AvatarV3;
using MiraifuAvatarPrototype;
using MiraifuAppearancePrototype;
namespace FutureCity
{
    // Scale the appearance around its floor anchor. The walker uses the same scale for its capsule.
    public sealed class V3AvatarAdapter : MonoBehaviour
    {
#if UNITY_EDITOR
        [SerializeField, Range(MiraifuWebAvatarReceiver.MinHeightPercent, MiraifuWebAvatarReceiver.MaxHeightPercent)]
        int heightPercent = MiraifuWebAvatarReceiver.DefaultHeightPercent;
#endif

        GameObject runtime;
        MiraifuRuntimeAvatarLab lab;
        MiraifuWebAvatarReceiver.WebChoice applied;

        public MiraifuWebAvatarReceiver.WebChoice AppliedChoice => applied == null ? null : JsonUtility.FromJson<MiraifuWebAvatarReceiver.WebChoice>(JsonUtility.ToJson(applied));
        public bool HasV3 => applied != null;
        public float HeightScale => (applied?.heightPercent ?? MiraifuWebAvatarReceiver.DefaultHeightPercent) / 100f;
        public AvatarMotion Motion => lab == null ? AvatarMotion.Idle : lab.Actor.Motion;
        public bool TryApply(MiraifuWebAvatarReceiver.WebChoice choice,out string error)
        {
            GameObject next=null;
            try
            {
                if(choice==null)throw new ArgumentException("V3の外見がありません。");
                string json=JsonUtility.ToJson(choice);
                if(applied!=null&&json==JsonUtility.ToJson(applied)){error="";return true;}
                var library=Resources.Load<V3AvatarLibrary>(V3AvatarLibrary.ResourcePath);
                if(library==null)throw new InvalidOperationException("V3のモデルがありません。");
                library.Validate();
                next=new GameObject("V3Appearance");next.SetActive(false);next.transform.SetParent(transform,false);
                var anchor=new GameObject("V3Visual").transform;anchor.SetParent(next.transform,false);
                var nextLab=next.AddComponent<MiraifuRuntimeAvatarLab>();nextLab.models=library.models;nextLab.anchor=anchor;nextLab.initialModelId=choice.baseAvatarId;
                var receiver=next.AddComponent<MiraifuWebAvatarReceiver>();receiver.lab=nextLab;
                var equipment=next.AddComponent<MiraifuAppearanceRuntime>();equipment.lab=nextLab;equipment.sets=library.appearances;
                next.SetActive(true);
                if(!receiver.TryApplyWebJson(json,out error))throw new ArgumentException(error);
                nextLab.Actor.transform.localRotation=Quaternion.identity;
                foreach(var collider in next.GetComponentsInChildren<Collider>(true))collider.enabled=false;
                foreach(var child in next.GetComponentsInChildren<Transform>(true))child.gameObject.layer=gameObject.layer;
                // Commit only after the complete model + equipment accepted the request.
                var appliedChoice=receiver.ReadAppliedChoice(choice);
                Clear();runtime=next;lab=nextLab;applied=appliedChoice;
#if UNITY_EDITOR
                heightPercent = applied.heightPercent;
#endif
                error="";return true;
            }
            catch(Exception exception){if(next!=null)Remove(next);error=exception.Message;return false;}
        }
        public void SetMotion(float speed, bool jumping, bool sitting = false)
        {
            if(lab==null||lab.Actor==null)return;
            var motion = sitting ? AvatarMotion.Sit : jumping ? AvatarMotion.Jump : speed > .2f ? AvatarMotion.Walk : AvatarMotion.Idle;
            if(lab.Actor.Motion!=motion)lab.SetMotion(motion);
        }
        public void Clear(){if(runtime!=null){runtime.SetActive(false);Remove(runtime);}runtime=null;lab=null;applied=null;}
        void OnDestroy(){Clear();}
        static void Remove(UnityEngine.Object value){if(Application.isPlaying)Destroy(value);else DestroyImmediate(value);}

#if UNITY_EDITOR
        void Update()
        {
            if (applied == null || heightPercent == applied.heightPercent) return;
            heightPercent = Mathf.Clamp(heightPercent, MiraifuWebAvatarReceiver.MinHeightPercent, MiraifuWebAvatarReceiver.MaxHeightPercent);
            lab.SetHeightPercent(heightPercent);
            applied.heightPercent = heightPercent;
        }

        [UnityEditor.MenuItem("CONTEXT/ImportedAvatar/若者女性の身長調整を試す")]
        static void PreviewYoungWomanHeight(UnityEditor.MenuCommand command)
        {
            if (!Application.isPlaying || command.context is not ImportedAvatar avatar ||
                avatar.V3Choice?.baseAvatarId == "young-woman") return;
            var library = Resources.Load<V3AvatarLibrary>(V3AvatarLibrary.ResourcePath);
            if (library?.catalog?.models is not { } models) return;
            var entry = Array.Find(models, model => model != null && model.id == "young-woman");
            if (entry != null && !avatar.TryApplyV3(entry.defaults, out var error)) Debug.LogWarning(error, avatar);
        }
#endif
    }
}

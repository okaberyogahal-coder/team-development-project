using System;
using System.Linq;
using System.Collections;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;
using UnityEngine.InputSystem;
using MiraifuAvatarPrototype;
using MiraifuAppearancePrototype;
namespace MiraifuFaceSeedWeb
{
    public sealed class MiraifuFaceSeedWebBridge : MonoBehaviour
    {
        [Serializable] public class CatalogModel {public string id;public MiraifuWebAvatarReceiver.WebChoice defaults;}
        [Serializable] public class Slot {public string key;public int count;}
        [Serializable] public class Catalog {public CatalogModel[] models;public Slot[] slots;public bool skinColorSupported=true;public string profile="face-seed-20261103";}
        [Serializable] public class State {public bool accepted,pairMatched,world;public string error,sourceJsonSha,bodyMesh,faceMesh;public float yaw;public Vector3 position;public MiraifuWebAvatarReceiver.WebChoice choice;}
        public bool world;public MiraifuRuntimeAvatarLab lab;public MiraifuWebAvatarReceiver receiver;public Camera viewCamera;public Catalog catalog;
        bool mouseDragging,touchDragging,tabPaused,dragDirty;Vector2 pointer;int width,height;float lastActiveAt,lastDragPublishAt;MiraifuWebAvatarReceiver.WebChoice last;
#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void MiraifuFaceSeedCatalog(string json);
        [DllImport("__Internal")] static extern void MiraifuFaceSeedReady();
        [DllImport("__Internal")] static extern void MiraifuFaceSeedState(string json);
#endif
        public void EnsureCatalogSlots()
        {
            if(catalog==null)return;
            var appearance=lab!=null?lab.GetComponent<MiraifuAppearanceRuntime>():null;
            int hatCount=appearance!=null&&appearance.sets!=null&&appearance.sets.Length>0&&appearance.sets.All(s=>s!=null&&s.hats!=null)
                ?appearance.sets.Min(s=>s.hats.Length):0;
            if(hatCount>0&&(catalog.slots==null||!catalog.slots.Any(s=>s.key=="hat")))
            {
                var list=(catalog.slots??Array.Empty<Slot>()).ToList();
                list.Add(new Slot{key="hat",count=hatCount});
                catalog.slots=list.ToArray();
            }
            if(catalog.models!=null)
                foreach(var model in catalog.models)
                    if(model?.defaults!=null&&model.defaults.hat<-1)model.defaults.hat=-1;
        }
        IEnumerator Start()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            Application.targetFrameRate = 60;
#endif
            MarkActive();
            EnsureCatalogSlots();
            yield return null;string first=Application.absoluteURL.Contains("gender=female")?"young-woman":"young-man";var choice=catalog.models.Single(m=>m.id==first).defaults;ApplyJson(JsonUtility.ToJson(choice));
#if UNITY_WEBGL && !UNITY_EDITOR
            MiraifuFaceSeedCatalog(JsonUtility.ToJson(catalog));MiraifuFaceSeedReady();
#endif
        }
        void MarkActive()
        {
            lastActiveAt = Time.unscaledTime;
#if UNITY_WEBGL && !UNITY_EDITOR
            if (!tabPaused && OnDemandRendering.renderFrameInterval != 1) OnDemandRendering.renderFrameInterval = 1;
#endif
        }
        [UnityEngine.Scripting.Preserve]
        public void SetPaused(string paused)
        {
            tabPaused = paused == "1";
#if UNITY_WEBGL && !UNITY_EDITOR
            OnDemandRendering.renderFrameInterval = tabPaused ? 60 : 1;
            if (!tabPaused) lastActiveAt = Time.unscaledTime;
#endif
        }
        [UnityEngine.Scripting.Preserve]
        public void ApplyJson(string json)
        {
            MarkActive();
            bool accepted=receiver.TryApplyWebJson(json,out var error);if(accepted){last=JsonUtility.FromJson<MiraifuWebAvatarReceiver.WebChoice>(json);Frame();}Publish(accepted,error);
        }
        void Frame()
        {
            if(world||lab.Actor==null)return;var renderers=lab.Actor.GetComponentsInChildren<SkinnedMeshRenderer>().Where(r=>r.enabled).ToArray();if(renderers.Length==0)return;var bounds=renderers[0].bounds;foreach(var renderer in renderers.Skip(1))bounds.Encapsulate(renderer.bounds);
            viewCamera.orthographic=true;viewCamera.transform.SetPositionAndRotation(new Vector3(bounds.center.x,bounds.center.y,-4),Quaternion.identity);viewCamera.orthographicSize=Mathf.Max(1.15f,Mathf.Max(bounds.extents.y*1.15f,bounds.extents.x/Mathf.Max(.2f,viewCamera.aspect)*1.2f));
        }
        void RotateByDeltaX(float delta)
        {
            if(Mathf.Abs(delta)<=0.01f)return;
            MarkActive();
            lab.anchor.Rotate(Vector3.up,-delta*360f/Mathf.Max(1,Screen.width),Space.World);
            if(Mathf.Abs(delta)>.1f)
            {
                dragDirty = true;
                if(Time.unscaledTime - lastDragPublishAt >= 0.25f)
                {
                    lastDragPublishAt = Time.unscaledTime;
                    dragDirty = false;
                    Publish(true,"");
                }
            }
        }
        void Update()
        {
            if(world)return;
            if(width!=Screen.width||height!=Screen.height){width=Screen.width;height=Screen.height;MarkActive();Frame();}
            var touchscreen=Touchscreen.current;
            if(touchscreen!=null)
            {
                var touch=touchscreen.primaryTouch;
                if(touch.press.isPressed)
                {
                    mouseDragging=false;
                    MarkActive();
                    var tp=touch.position.ReadValue();
                    if(!touchDragging||touch.press.wasPressedThisFrame){touchDragging=true;pointer=tp;}
                    else{float delta=tp.x-pointer.x;pointer=tp;RotateByDeltaX(delta);}
                    return;
                }
                if(touchDragging){touchDragging=false;if(dragDirty){dragDirty=false;Publish(true,"");}return;}
            }
            var mouse=Mouse.current;
            if(mouse!=null)
            {
                var p=mouse.position.ReadValue();
                if(mouse.leftButton.wasPressedThisFrame){mouseDragging=true;pointer=p;MarkActive();}
                if(mouseDragging&&(!mouse.leftButton.isPressed||mouse.leftButton.wasReleasedThisFrame)){mouseDragging=false;if(dragDirty){dragDirty=false;Publish(true,"");}}
                if(mouseDragging){float delta=p.x-pointer.x;pointer=p;RotateByDeltaX(delta);}
            }
#if UNITY_WEBGL && !UNITY_EDITOR
            if (!tabPaused && !mouseDragging && !touchDragging && Time.unscaledTime - lastActiveAt > 0.8f)
            {
                if (OnDemandRendering.renderFrameInterval != 6) OnDemandRendering.renderFrameInterval = 6;
            }
#endif
        }
        void OnApplicationFocus(bool hasFocus)
        {
            if(!hasFocus)
            {
                if(mouseDragging||touchDragging)
                {
                    mouseDragging=false;touchDragging=false;
                    if(dragDirty){dragDirty=false;Publish(true,"");}
                }
            }
        }
        void Publish(bool accepted,string error)
        {
            if(lab.Actor==null)return;var value=lab.Actor.Current;var body=lab.Actor.PartRenderer("body");var face=lab.Actor.PartRenderer("face");var model=lab.Actor.model;
            var state=new State{accepted=accepted,error=error,world=world,choice=last,position=lab.transform.position,yaw=lab.anchor.eulerAngles.y,sourceJsonSha=model.sourceJsonSha,bodyMesh=body.sharedMesh.name,faceMesh=face.sharedMesh.name,pairMatched=body.sharedMesh==model.parts.Single(p=>p.key=="body").meshes[value.expression]&&face.sharedMesh==model.parts.Single(p=>p.key=="face").meshes[value.expression]};
#if UNITY_WEBGL && !UNITY_EDITOR
            MiraifuFaceSeedState(JsonUtility.ToJson(state));
#endif
        }
    }
}

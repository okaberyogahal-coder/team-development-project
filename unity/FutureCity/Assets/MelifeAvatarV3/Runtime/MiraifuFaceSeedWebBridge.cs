using System;
using System.Linq;
using System.Collections;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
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
        bool mouseDragging,touchDragging,tabPaused,dragDirty,receivedExternalChoice,cameraHasTarget,resettingRotation;
        Vector2 pointer;int width,height;float lastActiveAt,lastDragPublishAt;
        string cameraZone="full";
        Vector3 targetCamPos;Quaternion targetCamRot=Quaternion.identity;
        MiraifuWebAvatarReceiver.WebChoice last;
        Texture2D pedestalTexture;Material pedestalMaterial;Material pedestalShadowMaterial;GameObject pedestalObject;
        static readonly Color StudioBg=new Color(0.937f,0.984f,0.988f,1f); // #EFFBFC ME LIFE canvas
#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void MiraifuFaceSeedCatalog(string json);
        [DllImport("__Internal")] static extern void MiraifuFaceSeedReady();
        [DllImport("__Internal")] static extern void MiraifuFaceSeedState(string json);
#endif
        void Awake()
        {
            if(!world&&lab!=null)lab.skipAutoStart=true;
        }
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
        void ConfigureStudio()
        {
            if(world)return;
            if(GraphicsSettings.currentRenderPipeline is UniversalRenderPipelineAsset urp)
            {
                urp.renderScale=1.0f;
                urp.msaaSampleCount=4;
            }
            if(viewCamera!=null)
            {
                viewCamera.allowMSAA=true;
                viewCamera.clearFlags=CameraClearFlags.SolidColor;
                viewCamera.backgroundColor=StudioBg;
                viewCamera.orthographic=false;
                viewCamera.fieldOfView=27f;
                viewCamera.nearClipPlane=0.1f;
                viewCamera.farClipPlane=30f;
            }
            // Bright ME LIFE studio trilight ambient so chins and necks stay clean and readable.
            RenderSettings.ambientMode=AmbientMode.Trilight;
            RenderSettings.ambientSkyColor=new Color(0.84f,0.92f,0.98f);
            RenderSettings.ambientEquatorColor=new Color(0.92f,0.94f,0.96f);
            RenderSettings.ambientGroundColor=new Color(0.79f,0.86f,0.91f);
            var lights=FindObjectsByType<Light>(FindObjectsSortMode.None);
            int dirIndex=0;
            foreach(var l in lights)
            {
                if(l.type!=LightType.Directional)continue;
                if(dirIndex==0)
                {
                    l.color=new Color(1.0f,0.975f,0.935f);
                    l.intensity=1.08f;
                    l.transform.rotation=Quaternion.Euler(32f,150f,0f);
                }
                else
                {
                    l.color=new Color(0.84f,0.93f,1.0f);
                    l.intensity=0.45f;
                    l.transform.rotation=Quaternion.Euler(18f,-45f,0f);
                }
                dirIndex++;
            }
            // Hide edge-on prototype ground planes and place a soft ME LIFE studio pedestal disc.
            foreach(var mr in FindObjectsByType<MeshRenderer>(FindObjectsSortMode.None))
            {
                if(mr.gameObject.name.IndexOf("Ground",StringComparison.OrdinalIgnoreCase)>=0)
                    mr.enabled=false;
            }
            CreateStudioPedestal();
        }
        void CreateStudioPedestal()
        {
            if(pedestalObject!=null||lab==null)return;
            var shader=Shader.Find("Universal Render Pipeline/Lit")??Shader.Find("Standard");
            if(shader==null)return;

            // True 3D circular podium centered directly under lab.anchor (no quad corners!).
            pedestalMaterial=new Material(shader);
            pedestalMaterial.SetColor("_BaseColor",new Color(0.81f,0.92f,0.97f,1f));
            pedestalMaterial.SetColor("_Color",new Color(0.81f,0.92f,0.97f,1f));
            pedestalMaterial.SetFloat("_Smoothness",0.12f);

            pedestalShadowMaterial=new Material(shader);
            pedestalShadowMaterial.SetColor("_BaseColor",new Color(0.71f,0.85f,0.92f,1f));
            pedestalShadowMaterial.SetColor("_Color",new Color(0.71f,0.85f,0.92f,1f));
            pedestalShadowMaterial.SetFloat("_Smoothness",0.08f);

            Vector3 anchorPos=lab.anchor!=null?lab.anchor.position:lab.transform.position;
            pedestalObject=new GameObject("MelifeStudioPedestal");
            pedestalObject.transform.position=new Vector3(anchorPos.x,anchorPos.y,anchorPos.z);

            var disc=GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            disc.name="PedestalDisc";
            var col=disc.GetComponent<Collider>();
            if(col!=null)Destroy(col);
            disc.transform.SetParent(pedestalObject.transform,false);
            disc.transform.localPosition=new Vector3(0f,-0.018f,0f);
            disc.transform.localScale=new Vector3(1.12f,0.018f,1.12f);
            var discRend=disc.GetComponent<MeshRenderer>();
            discRend.sharedMaterial=pedestalMaterial;
            discRend.shadowCastingMode=ShadowCastingMode.Off;
            discRend.receiveShadows=false;

            var shadowDisc=GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            shadowDisc.name="PedestalContactShadow";
            var col2=shadowDisc.GetComponent<Collider>();
            if(col2!=null)Destroy(col2);
            shadowDisc.transform.SetParent(pedestalObject.transform,false);
            shadowDisc.transform.localPosition=new Vector3(0f,-0.001f,0f);
            shadowDisc.transform.localScale=new Vector3(0.56f,0.002f,0.56f);
            var shadowRend=shadowDisc.GetComponent<MeshRenderer>();
            shadowRend.sharedMaterial=pedestalShadowMaterial;
            shadowRend.shadowCastingMode=ShadowCastingMode.Off;
            shadowRend.receiveShadows=false;
        }
        IEnumerator Start()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            Application.targetFrameRate = 60;
#endif
            ConfigureStudio();
            MarkActive();
            EnsureCatalogSlots();
            yield return null;
#if UNITY_WEBGL && !UNITY_EDITOR
            MiraifuFaceSeedCatalog(JsonUtility.ToJson(catalog));
            MiraifuFaceSeedReady();
            // Give the embedded host a brief window to deliver the account's avatar before spawning a default model.
            float deadline=Time.unscaledTime+0.35f;
            while(!receivedExternalChoice&&Time.unscaledTime<deadline)yield return null;
            if(!receivedExternalChoice)
            {
                string first=Application.absoluteURL.Contains("gender=female")?"young-woman":"young-man";
                var choice=catalog.models.Single(m=>m.id==first).defaults;
                ApplyJson(JsonUtility.ToJson(choice));
            }
#else
            string first=Application.absoluteURL.Contains("gender=female")?"young-woman":"young-man";
            var choice=catalog.models.Single(m=>m.id==first).defaults;
            ApplyJson(JsonUtility.ToJson(choice));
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
        public void SetCameraFocus(string zone)
        {
            if(zone!="head"&&zone!="full")return;
            cameraZone=zone;
            MarkActive();
            ComputeCameraTarget(false);
        }
        [UnityEngine.Scripting.Preserve]
        public void ResetRotation(string _)
        {
            resettingRotation=true;
            MarkActive();
        }
        [UnityEngine.Scripting.Preserve]
        public void ApplyJson(string json)
        {
            receivedExternalChoice=true;
            MarkActive();
            bool modelSwitched=lab!=null&&lab.Actor==null;
            string prevId=lab?.Actor?.model?.modelId;
            bool accepted=receiver.TryApplyWebJson(json,out var error);
            if(accepted)
            {
                last=JsonUtility.FromJson<MiraifuWebAvatarReceiver.WebChoice>(json);
                bool snap=modelSwitched||!cameraHasTarget||prevId!=lab?.Actor?.model?.modelId;
                ComputeCameraTarget(snap);
            }
            Publish(accepted,error);
        }
        void ComputeCameraTarget(bool snap)
        {
            if(world||lab==null||lab.Actor==null||viewCamera==null)return;
            var renderers=lab.Actor.GetComponentsInChildren<SkinnedMeshRenderer>().Where(r=>r.enabled).ToArray();
            if(renderers.Length==0)return;
            Bounds bounds=default;
            bool hasBounds=false;
            for(int i=0;i<renderers.Length;i++)
            {
                var b=renderers[i].bounds;
                // Remove the +0.6m (+0.3m/side) culling pad added for world frustum safety so framing stays crisp.
                Vector3 tightExtents=new Vector3(Mathf.Max(0.05f,b.extents.x-0.3f),Mathf.Max(0.05f,b.extents.y-0.3f),Mathf.Max(0.05f,b.extents.z-0.3f));
                var tb=new Bounds(b.center,tightExtents*2f);
                if(!hasBounds){bounds=tb;hasBounds=true;}
                else bounds.Encapsulate(tb);
            }
            if(!hasBounds)return;
            if(pedestalObject!=null)
            {
                Vector3 anchorPos=lab.anchor!=null?lab.anchor.position:lab.transform.position;
                pedestalObject.transform.position=anchorPos;
            }
            float aspect=Mathf.Max(0.3f,viewCamera.aspect);
            float fovRad=viewCamera.fieldOfView*Mathf.Deg2Rad;
            float tanHalfV=Mathf.Tan(fovRad*0.5f);
            float tanHalfH=tanHalfV*aspect;

            Vector3 lookAt;
            float halfH,halfW,pitchDeg;
            if(cameraZone=="head")
            {
                float top=bounds.max.y+0.10f;
                float bottom=Mathf.Max(bounds.min.y,bounds.max.y-0.52f);
                lookAt=new Vector3(bounds.center.x,(top+bottom)*0.5f,bounds.center.z);
                halfH=(top-bottom)*0.56f;
                halfW=Mathf.Max(0.24f,bounds.extents.x*0.72f);
                pitchDeg=2f;
            }
            else
            {
                float top=bounds.max.y+0.07f;
                float bottom=Mathf.Min(0f,bounds.min.y)-0.05f;
                lookAt=new Vector3(bounds.center.x,(top+bottom)*0.5f,bounds.center.z);
                halfH=(top-bottom)*0.56f;
                halfW=Mathf.Max(0.32f,bounds.extents.x*1.12f);
                pitchDeg=4.5f;
            }
            float distV=halfH/Mathf.Max(0.05f,tanHalfV);
            float distH=halfW/Mathf.Max(0.05f,tanHalfH);
            float dist=Mathf.Max(1.35f,Mathf.Max(distV,distH)+bounds.extents.z);
            float pitchRad=pitchDeg*Mathf.Deg2Rad;
            Vector3 offset=new Vector3(0f,Mathf.Sin(pitchRad)*dist,-Mathf.Cos(pitchRad)*dist);
            targetCamPos=lookAt+offset;
            targetCamRot=Quaternion.LookRotation((lookAt-targetCamPos).normalized,Vector3.up);
            cameraHasTarget=true;
            if(snap)
            {
                viewCamera.transform.SetPositionAndRotation(targetCamPos,targetCamRot);
            }
        }
        void RotateByDeltaX(float delta)
        {
            if(Mathf.Abs(delta)<=0.01f)return;
            resettingRotation=false;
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
            if(width!=Screen.width||height!=Screen.height){width=Screen.width;height=Screen.height;MarkActive();ComputeCameraTarget(true);}
            if(cameraHasTarget&&viewCamera!=null)
            {
                float k=1f-Mathf.Exp(-14f*Time.unscaledDeltaTime);
                if((viewCamera.transform.position-targetCamPos).sqrMagnitude>0.00001f)
                {
                    viewCamera.transform.position=Vector3.Lerp(viewCamera.transform.position,targetCamPos,k);
                    viewCamera.transform.rotation=Quaternion.Slerp(viewCamera.transform.rotation,targetCamRot,k);
                    MarkActive();
                }
                else
                {
                    viewCamera.transform.SetPositionAndRotation(targetCamPos,targetCamRot);
                }
            }
            if(resettingRotation&&lab!=null&&lab.anchor!=null)
            {
                float k=1f-Mathf.Exp(-14f*Time.unscaledDeltaTime);
                lab.anchor.localRotation=Quaternion.Slerp(lab.anchor.localRotation,Quaternion.identity,k);
                MarkActive();
                if(Quaternion.Angle(lab.anchor.localRotation,Quaternion.identity)<0.25f)
                {
                    lab.anchor.localRotation=Quaternion.identity;
                    resettingRotation=false;
                    Publish(true,"");
                }
            }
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
            if (!tabPaused && !mouseDragging && !touchDragging && !resettingRotation && Time.unscaledTime - lastActiveAt > 0.8f)
            {
                // Keep 30 FPS idle breathing smooth on PC while halving GPU cost.
                if (OnDemandRendering.renderFrameInterval != 2) OnDemandRendering.renderFrameInterval = 2;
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
        void OnDestroy()
        {
            if(pedestalMaterial!=null)Destroy(pedestalMaterial);
            if(pedestalShadowMaterial!=null)Destroy(pedestalShadowMaterial);
            if(pedestalTexture!=null)Destroy(pedestalTexture);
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

using System.Collections;
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using Melife.AvatarV3;
using MiraifuAvatarPrototype;
using MiraifuAppearancePrototype;

namespace FutureCity.Tests
{
    public class BenchTransitionPlayModeTests
    {
        GameObject fixture;
        float previousCaptureDelta;bool fixedStep;
        [UnityTearDown] public IEnumerator Cleanup() { if(fixedStep)Time.captureDeltaTime=previousCaptureDelta; Object.Destroy(fixture); yield return null; }
        [UnityTest] public IEnumerator YoungMan() => Check(0);
        [UnityTest] public IEnumerator YoungWoman() => Check(1);
        [UnityTest] public IEnumerator MiddleAgedMan() => Check(2);
        [UnityTest] public IEnumerator MiddleAgedWoman() => Check(3);
        [UnityTest] public IEnumerator ElderlyMan() => Check(4);
        [UnityTest] public IEnumerator ElderlyWoman() => Check(5);
        [UnityTest] public IEnumerator RearApproachGoesAroundTheBench()
        {
            previousCaptureDelta=Time.captureDeltaTime;Time.captureDeltaTime=1f/60f;fixedStep=true;
            fixture=new GameObject("RearApproachFixture");
            var floor=GameObject.CreatePrimitive(PrimitiveType.Cube);floor.transform.SetParent(fixture.transform);floor.transform.position=Vector3.down*.1f;floor.transform.localScale=new Vector3(10,.2f,10);
            var bench=GameObject.CreatePrimitive(PrimitiveType.Cube);bench.transform.SetParent(fixture.transform);bench.transform.position=Vector3.up*.225f;bench.transform.localScale=new Vector3(2.2f,.45f,.6f);
            var root=new GameObject("Player");root.transform.SetParent(fixture.transform);var walker=root.AddComponent<PlayerWalker>();walker.Place(Vector3.back*1.15f,0f);
            var seatGo=new GameObject("Seat");seatGo.transform.SetParent(fixture.transform);var seat=seatGo.AddComponent<BenchSeat>();seat.Init(Vector3.zero,0f,.45f);
            var worldGo=new GameObject("World");worldGo.transform.SetParent(fixture.transform);var world=worldGo.AddComponent<MiraiWorld>();world.enabled=false;
            var flags=BindingFlags.Instance|BindingFlags.NonPublic;typeof(MiraiWorld).GetField("player",flags).SetValue(world,walker);typeof(MiraiWorld).GetField("currentSeat",flags).SetValue(world,seat);
            System.Action arrived=()=>walker.Sit(Vector3.zero,0f,Vector3.forward*1.15f,.45f);
            typeof(MiraiWorld).GetMethod("ApproachSeatFromFront",flags).Invoke(world,new object[]{seat,Vector3.forward*1.15f,arrived});
            float deadline=Time.time+12f;bool passedBeside=false;
            while(!walker.IsSitting&&Time.time<deadline)
            {
                Assert.That(root.transform.position.y,Is.LessThan(.12f),"The approach must not step onto the seat");
                passedBeside|=Mathf.Abs(root.transform.position.x)>1.7f;yield return null;
            }
            Assert.That(walker.IsSitting,Is.True);Assert.That(passedBeside,Is.True);
            Assert.That(root.transform.position.z,Is.GreaterThan(.8f),"Lowering must start in front of the bench");
            yield return new WaitForSeconds(1f);Assert.That(walker.IsSeatTransitioning,Is.False);
            Assert.That(root.GetComponent<CharacterController>().stepOffset,Is.EqualTo(.5f));
        }
        [UnityTest] public IEnumerator BlockedExitStaysSeated()
        {
            fixture=new GameObject("BlockedSeatFixture");
            var floor=GameObject.CreatePrimitive(PrimitiveType.Cube);floor.transform.SetParent(fixture.transform);
            floor.transform.position=Vector3.down*.1f;floor.transform.localScale=new Vector3(10,.2f,10);
            var root=new GameObject("Player");root.transform.SetParent(fixture.transform);
            var walker=root.AddComponent<PlayerWalker>();walker.Place(Vector3.forward*1.15f,0f);
            walker.Sit(Vector3.zero,0f,Vector3.forward*1.15f,.45f);yield return new WaitForSeconds(1f);
            Assert.That(walker.IsSitting&&!walker.IsSeatTransitioning,Is.True);
            var blocker=GameObject.CreatePrimitive(PrimitiveType.Cube);blocker.transform.SetParent(fixture.transform);
            blocker.transform.position=Vector3.up;blocker.transform.localScale=new Vector3(4,2,4);Physics.SyncTransforms();
            walker.StandUp();
            Assert.That(walker.IsSitting&&!walker.IsSeatTransitioning,Is.True,"No free exit must leave the player seated");
            Object.Destroy(blocker);yield return null;Physics.SyncTransforms();walker.StandUp();yield return new WaitForSeconds(.8f);
            Assert.That(walker.IsSitting||walker.IsSeatTransitioning,Is.False);
            Assert.That(root.transform.position.z,Is.GreaterThan(.5f));
        }

        IEnumerator Check(int index)
        {
            fixture = new GameObject("BenchTransitionFixture");
            var floor = GameObject.CreatePrimitive(PrimitiveType.Cube); floor.transform.SetParent(fixture.transform);
            floor.transform.position = new Vector3(0,-.1f,0); floor.transform.localScale = new Vector3(10,.2f,10);
            var bench = GameObject.CreatePrimitive(PrimitiveType.Cube); bench.transform.SetParent(fixture.transform);
            bench.transform.position = new Vector3(0,.225f,0); bench.transform.localScale = new Vector3(2.2f,.45f,.6f);
            var root = new GameObject("Player"); root.transform.SetParent(fixture.transform);
            var walker = root.AddComponent<PlayerWalker>(); walker.enabled = false;
            var camera = new GameObject("Camera"); camera.transform.SetParent(fixture.transform);
            walker.cam = camera.AddComponent<Camera>(); walker.cam.enabled = false;
            var body = new GameObject("Body"); body.transform.SetParent(root.transform); body.layer = PlayerWalker.PeopleLayer;
            var imported = body.AddComponent<ImportedAvatar>();
            var library = Resources.Load<V3AvatarLibrary>(V3AvatarLibrary.ResourcePath);
            var model = library.models[index];
            Assert.That(imported.TryApplyV3(library.catalog.models.Single(m=>m.id==model.modelId).defaults,out var error),Is.True,error);
            walker.body = body.transform;
            var appearance = body.GetComponentInChildren<MiraifuAppearanceRuntime>();
            var state = appearance.Current; state.glasses=0; state.accessory=2; appearance.Apply(state);
            string saved = JsonUtility.ToJson(appearance.Current);
            var actor = body.GetComponentInChildren<MiraifuRuntimeAvatar>();
            var animator = body.GetComponentInChildren<Animator>();
            var hip = animator.GetBoneTransform(HumanBodyBones.LeftUpperLeg);
            Vector3 approach = new Vector3(0,0,1.15f);
            walker.Place(approach,180f); walker.enabled=true;
            yield return new WaitForSeconds(.1f);
            var start = root.transform.position; float beforeHip=hip.position.y;
            walker.Sit(Vector3.zero,0f,approach,.45f);
            Assert.That(root.transform.position,Is.EqualTo(start),"Sit must not teleport a standing avatar onto the bench");
            Assert.That(walker.IsSeatTransitioning,Is.True);
            var worldGo=new GameObject("WorldInputFixture");worldGo.transform.SetParent(fixture.transform);
            var world=worldGo.AddComponent<MiraiWorld>();world.enabled=false;
            typeof(MiraiWorld).GetField("player",BindingFlags.Instance|BindingFlags.NonPublic).SetValue(world,walker);
            var prompt=typeof(MiraiWorld).GetMethod("ActivatePrompt",BindingFlags.Instance|BindingFlags.NonPublic);
            float deadline=Time.time+2f;float previousY=hip.position.y;bool sawBent=false;
            while(walker.IsSeatTransitioning&&Time.time<deadline)
            {
                // The E/button action and movement requests must not restart or reverse an in-flight transition.
                prompt.Invoke(world,null);walker.StandUp();walker.MoveTo(Vector3.one*20);walker.TryJump();walker.Sit(Vector3.one*20,90);
                Assert.That(root.transform.position.y,Is.InRange(-.02f,.08f),"The controller root must stay on the floor, not the seat surface");
                Assert.That(Vector3.Distance(root.transform.position,Vector3.one*20),Is.GreaterThan(10f));
                yield return null;
                float y=hip.position.y;
                Assert.That(Mathf.Abs(y-previousY),Is.LessThan(.18f),"No one-frame pelvis snap");previousY=y;
                if(y<beforeHip-.12f&&walker.IsSeatTransitioning)sawBent=true;
            }
            Assert.That(walker.IsSeatTransitioning,Is.False);Assert.That(sawBent,Is.True);
            Assert.That(walker.IsSitting,Is.True);Assert.That(actor.Motion,Is.EqualTo(AvatarMotion.Sit));
            Assert.That(Vector3.Distance(root.transform.position,Vector3.zero),Is.LessThan(.01f));
            Assert.That(hip.position.y,Is.InRange(.45f,.65f));
            var knee=animator.GetBoneTransform(HumanBodyBones.LeftLowerLeg);
            var foot=animator.GetBoneTransform(HumanBodyBones.LeftFoot);
            Assert.That(Mathf.Abs(hip.position.y-knee.position.y),Is.LessThan(.25f),"Seated thighs must be near horizontal, not a lowered standing pose");
            Assert.That(knee.position.y-foot.position.y,Is.GreaterThan(.2f),"Seated shins must extend toward the floor");
            float motionTime=actor.MotionTime;yield return new WaitForSeconds(.1f);
            Assert.That(actor.MotionTime,Is.GreaterThan(motionTime),"SitIdle continues playing");
            AssertEquipment(appearance,saved);
            walker.StandUp();Assert.That(walker.IsSeatTransitioning,Is.True);
            deadline=Time.time+2f;
            while(walker.IsSeatTransitioning&&Time.time<deadline)
            {
                prompt.Invoke(world,null);walker.StandUp();walker.TryJump();yield return null;
                Assert.That(root.transform.position.y,Is.InRange(-.02f,.08f));
            }
            Assert.That(walker.IsSeatTransitioning,Is.False);Assert.That(walker.IsSitting,Is.False);
            Assert.That(root.transform.position.z,Is.GreaterThan(1f));Assert.That(hip.position.y,Is.GreaterThan(.8f));
            AssertEquipment(appearance,saved);
            walker.MoveTo(root.transform.position+Vector3.right*2f);yield return new WaitForSeconds(.4f);
            Assert.That(walker.WalkingSpeed,Is.GreaterThan(.2f));Assert.That(actor.Motion,Is.EqualTo(AvatarMotion.Walk));
            AssertEquipment(appearance,saved);
            walker.StopAuto();yield return new WaitForSeconds(.6f);
            Assert.That(actor.Motion,Is.EqualTo(AvatarMotion.Idle));
            // Teleport is an explicit cancellation path, including restoring the disabled controller.
            walker.Sit(Vector3.zero,0f,approach,.45f);walker.Teleport(approach,0f);yield return null;
            Assert.That(walker.IsSeatTransitioning||walker.IsSitting,Is.False);
            Assert.That(root.GetComponent<CharacterController>().enabled,Is.True);
            Debug.Log("BENCH_TRANSITION_PASS "+model.modelId);
        }
        static void AssertEquipment(MiraifuAppearanceRuntime appearance,string saved)
        {
            Assert.That(JsonUtility.ToJson(appearance.Current),Is.EqualTo(saved));
            Assert.That(appearance.EquipmentRenderers.Length,Is.EqualTo(3));
            Assert.That(appearance.EquipmentRenderers.All(r=>r!=null&&r.enabled&&r.gameObject.activeInHierarchy),Is.True);
            Assert.That(appearance.GetComponentsInChildren<SkinnedMeshRenderer>().Count(r=>r.name.StartsWith("PrototypeEquipment_")),Is.EqualTo(3));
            var actor=appearance.lab.Actor;
        }
    }
}

using System.Collections;
using Melife.AvatarV3;
using MiraifuAvatarPrototype;
using NUnit.Framework;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.TestTools;

namespace FutureCity.Tests
{
    public class WorldUpgradeTests
    {
        [Test]
        public void BenchSeatRejectsSecondPlayerReservationAndNpcReservationIsPreserved()
        {
            var go = new GameObject("BenchSeatFixture");
            try
            {
                var seat = go.AddComponent<BenchSeat>();
                seat.Init(Vector3.zero, 0f, 0.45f);
                Assert.That(seat.seatPoint.y, Is.EqualTo(0f), "The sitting root is the floor/foot position.");
                Assert.That(seat.SurfaceY, Is.EqualTo(0.45f));

                Assert.That(seat.TryReserveByPlayer(), Is.True);
                Assert.That(seat.TryReserveByPlayer(), Is.False);

                seat.ReleasePlayerReservation();
                Assert.That(seat.occupied, Is.False);

                seat.SetNpcOccupied(true);
                Assert.That(seat.occupied, Is.True);
                Assert.That(seat.TryReserveByPlayer(), Is.False);

                seat.SetNpcOccupied(false);
                Assert.That(seat.occupied, Is.False);
            }
            finally { Object.DestroyImmediate(go); }
        }

        [UnityTest]
        public IEnumerator CreativePlayerUsesTheSeatedPoseWithoutChangingControllers()
        {
            EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            yield return new EnterPlayMode();
            var root = new GameObject("SeatedPlayerFixture");
            var player = root.AddComponent<PlayerWalker>();
            var cameraObject = new GameObject("Camera");
            cameraObject.transform.SetParent(root.transform);
            player.cam = cameraObject.AddComponent<Camera>();
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/MiraifuCreativeGenerated/MiraifuCreativeAvatar.prefab");
            player.body = Object.Instantiate(prefab, root.transform).transform;
            var animator = player.body.GetComponentInChildren<Animator>();
            var movementController = animator.runtimeAnimatorController;
            var floor = new Vector3(2f, 0.38f, 3f);

            ApproachSeat(player, floor);
            yield return null;
            yield return null;
            bool sat = animator.GetCurrentAnimatorStateInfo(0).IsName("Movement Layer.Sit");
            bool keptController = animator.runtimeAnimatorController == movementController;
            Vector3 playerPosition = root.transform.position;
            var leftHip = animator.GetBoneTransform(HumanBodyBones.LeftUpperLeg);
            var rightHip = animator.GetBoneTransform(HumanBodyBones.RightUpperLeg);
            float hipHeight = (leftHip.position.y + rightHip.position.y) * 0.5f;

            player.StandUp();
            bool returnedToMovement = animator.runtimeAnimatorController == movementController;
            Vector3 visualPosition = player.body.localPosition;
            Object.Destroy(root);
            yield return new ExitPlayMode();

            Assert.That(sat, Is.True);
            Assert.That(keptController, Is.True);
            Assert.That(playerPosition, Is.EqualTo(floor));
            Assert.That(hipHeight, Is.InRange(0.88f, 1.03f));
            Assert.That(returnedToMovement, Is.True);
            Assert.That(visualPosition, Is.EqualTo(Vector3.zero));
        }

        static void ApproachSeat(PlayerWalker player, Vector3 floor)
        {
            player.MoveTo(player.transform.position, () => player.Sit(floor, 0f, surfaceY: 0.88f));
        }

        [UnityTest]
        public IEnumerator CreativePlayerCanWalkAndJumpAfterStandingUp()
        {
            EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            yield return new EnterPlayMode();
            var floor = GameObject.CreatePrimitive(PrimitiveType.Cube);
            floor.transform.SetPositionAndRotation(Vector3.down * 0.5f, Quaternion.identity);
            floor.transform.localScale = new Vector3(50f, 1f, 50f);
            var root = new GameObject("LocomotionAfterSittingFixture");
            root.transform.position = Vector3.up * 0.08f;
            var player = root.AddComponent<PlayerWalker>();
            var cameraObject = new GameObject("Camera");
            cameraObject.transform.SetParent(root.transform);
            player.cam = cameraObject.AddComponent<Camera>();
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/MiraifuCreativeGenerated/MiraifuCreativeAvatar.prefab");
            player.body = Object.Instantiate(prefab, root.transform).transform;
            var animator = player.body.GetComponentInChildren<Animator>();

            yield return AdvanceSimulation(0.2f);
            var controller = root.GetComponent<CharacterController>();
            Vector3 startPosition = root.transform.position;
            player.MoveTo(startPosition + Vector3.forward * 5f);
            yield return AdvanceSimulation(0.35f);
            bool walkedBeforeSitting = PlaysLocomotionClip(animator);
            var seatFloor = new Vector3(2f, 0f, 3f);
            player.Sit(seatFloor, 0f, surfaceY: 0.45f);
            yield return null;
            yield return null;
            player.StandUp();
            yield return AdvanceSimulation(0.25f);

            Vector3 standPosition = root.transform.position;
            player.MoveTo(standPosition + Vector3.forward * 5f);
            yield return AdvanceSimulation(0.35f);
            bool walkedAfterStanding = PlaysLocomotionClip(animator);
            // Dropping from above the floor must not trigger the jump animator.
            player.Teleport(root.transform.position + Vector3.up, 0f);
            bool playedJumpDuringFall = false;
            float deadline = Time.time + 1f;
            do
            {
                playedJumpDuringFall |= PlaysJump(animator);
                yield return null;
            } while (!controller.isGrounded && Time.time < deadline);
            bool groundedAfterFall = controller.isGrounded;
            float floorHeight = root.transform.position.y;

            bool playedJumpAfterStanding = false;
            player.TryJump();
            deadline = Time.time + 0.45f;
            do
            {
                playedJumpAfterStanding |= PlaysJump(animator);
                yield return null;
            } while (Time.time < deadline);

            Object.Destroy(root);
            Object.Destroy(floor);
            yield return new ExitPlayMode();

            Assert.That(walkedBeforeSitting, Is.True, "The fixture must play a locomotion clip before taking a seat.");
            Assert.That(groundedAfterFall, Is.True, $"The fixture must land before jumping again (y = {floorHeight}).");
            Assert.That(playedJumpDuringFall, Is.False, "A passive fall must not start a jump clip.");
            Assert.That((walkedAfterStanding, playedJumpAfterStanding), Is.EqualTo((true, true)),
                "After standing, both the locomotion clip and the airborne jump state must play.");
        }

        [UnityTest]
        public IEnumerator V3PlayerKeepsJumpPlayingThroughTheApex()
        {
            EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            yield return new EnterPlayMode();
            var floor = GameObject.CreatePrimitive(PrimitiveType.Cube);
            floor.transform.position = Vector3.down * 0.5f;
            floor.transform.localScale = new Vector3(50f, 1f, 50f);
            var root = new GameObject("V3JumpFixture");
            var player = root.AddComponent<PlayerWalker>();
            var cameraObject = new GameObject("Camera");
            cameraObject.transform.SetParent(root.transform);
            player.cam = cameraObject.AddComponent<Camera>();
            player.body = ImportedAvatar.TryBuild(root.transform, "PlayerAvatar", 1f, 40, false).transform;
            var imported = player.body.GetComponent<ImportedAvatar>();
            var library = Resources.Load<V3AvatarLibrary>(V3AvatarLibrary.ResourcePath);
            Assert.That(imported.TryApplyV3(library.catalog.models[0].defaults, out var error), Is.True, error);
            var avatar = player.body.GetComponentInChildren<MiraifuRuntimeAvatar>();
            var controller = root.GetComponent<CharacterController>();
            player.Teleport(Vector3.up * 0.6f, 0f);

            bool playedJumpDuringFall = false;
            float deadline = Time.time + 1f;
            do
            {
                playedJumpDuringFall |= avatar.Motion == AvatarMotion.Jump;
                yield return null;
            } while (!controller.isGrounded && Time.time < deadline);
            bool groundedAfterFall = controller.isGrounded;
            float floorHeight = root.transform.position.y;

            int jumpFrames = 0;
            float lastMotionTime = 0f;
            bool restartedInAir = false;
            bool touchedDown = false;
            player.TryJump();
            deadline = Time.time + 1.2f;
            do
            {
                if (!controller.isGrounded && avatar.Motion == AvatarMotion.Jump)
                {
                    jumpFrames++;
                    restartedInAir |= avatar.MotionTime < lastMotionTime;
                    lastMotionTime = avatar.MotionTime;
                }
                else if (jumpFrames > 0 && controller.isGrounded) touchedDown = true;
                else if (jumpFrames > 0 && !touchedDown) restartedInAir = true;
                yield return null;
            } while (Time.time < deadline);

            var finalMotion = avatar.Motion;
            Object.Destroy(root);
            Object.Destroy(floor);
            yield return new ExitPlayMode();

            Assert.That(playedJumpDuringFall, Is.False, "A passive fall must leave the V3 jump clip inactive.");
            Assert.That(groundedAfterFall, Is.True, $"The fixture must land before jumping again (y = {floorHeight}).");
            Assert.That(jumpFrames, Is.GreaterThan(2), "A player-initiated jump must play a sustained jump clip.");
            Assert.That(restartedInAir, Is.False, "The jump clip must keep its playback progress until landing.");
            Assert.That(touchedDown, Is.True);
            Assert.That(finalMotion, Is.EqualTo(AvatarMotion.Idle));
        }

        static bool PlaysJump(Animator animator)
        {
            return animator.GetCurrentAnimatorStateInfo(0).IsName("Movement Layer.Jump")
                || animator.GetNextAnimatorStateInfo(0).IsName("Movement Layer.Jump");
        }

        static bool PlaysLocomotionClip(Animator animator)
        {
            foreach (var info in animator.GetCurrentAnimatorClipInfo(0))
                if (info.weight > 0.25f && (info.clip.name.StartsWith("Walk_") || info.clip.name.StartsWith("Run_")))
                    return true;
            return false;
        }

        static IEnumerator AdvanceSimulation(float seconds)
        {
            float deadline = Time.time + seconds;
            while (Time.time < deadline) yield return null;
        }

        [Test]
        public void AnimeEdgesUseMsaaWithoutASecondScreenBlurPass()
        {
            var go=new GameObject("AnimeQualityFixture");
            var pipeline=UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline;
            string saved=EditorJsonUtility.ToJson(pipeline);
            try
            {
                var camera=go.AddComponent<Camera>();
                PostFXSetup.Apply(camera,go.transform,anime:true);
                var data=go.GetComponent("UniversalAdditionalCameraData");
                Assert.That(data,Is.Not.Null);
                Assert.That(data.GetType().GetProperty("antialiasing").GetValue(data).ToString(),Is.EqualTo("None"),"MSAA already smooths geometry; a second full-screen filter softens the world");
                Assert.That(pipeline.GetType().GetProperty("msaaSampleCount").GetValue(pipeline),Is.EqualTo(4));
                Assert.That(pipeline.GetType().GetProperty("renderScale").GetValue(pipeline),Is.EqualTo(1f));
            }
            finally { EditorJsonUtility.FromJsonOverwrite(saved,pipeline);Object.DestroyImmediate(go); }
        }
        [Test]
        public void NewWorldDefaultsToAnimeScenery()
        {
            var go = new GameObject("UpgradeFixture");
            try
            {
                var bootstrap = go.AddComponent<FutureCityBootstrap>();
                var anime = typeof(FutureCityBootstrap).GetField("animeStyle");
                Assert.That(anime, Is.Not.Null, "The new scenery must be installed.");
                Assert.That(anime.GetValue(bootstrap), Is.EqualTo(true));
            }
            finally { Object.DestroyImmediate(go); }
        }

        [Test]
        public void NewWorldShadersCompile()
        {
            foreach (var guid in AssetDatabase.FindAssets("t:Shader", new[] { "Assets/FutureCity/Resources/FutureCityShaders" }))
            {
                var shader = AssetDatabase.LoadAssetAtPath<Shader>(AssetDatabase.GUIDToAssetPath(guid));
                Assert.That(ShaderUtil.ShaderHasError(shader), Is.False, shader.name);
            }
        }

        [Test]
        public void AnimeWorldStillUsesInstalledAvatarForPlayerAndNpc()
        {
            var library = MaterialLibrary.Create(null, null, 42, true);
            Assert.That(library.IsAnime, Is.True, "The new URP scenery must use MiraiToon materials.");
            foreach (var name in new[] { "PlayerAvatar", "Demo_Upgrade" })
            {
                var actor = PersonFactory.Build(library, null, name, 1f, Color.white, 40, false);
                try
                {
                    Assert.That(actor.GetComponent<ImportedAvatar>(), Is.Not.Null);
                    Assert.That(actor.GetComponentInChildren<Animator>(), Is.Not.Null);
                }
                finally { Object.DestroyImmediate(actor); }
            }
        }
    }
}

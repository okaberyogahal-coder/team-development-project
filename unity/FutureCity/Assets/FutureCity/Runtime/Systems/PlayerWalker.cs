using UnityEngine;
using MiraifuAvatarPrototype;

namespace FutureCity
{
    /// <summary>
    /// 三人称で街を歩くプレイヤー。
    ///  - 視点：通常はカーソルを表示。ドラッグで見回す。V でマウス固定を切り替え、Esc で解除
    ///          カーソルを出しているときは、左右どちらかのボタンでドラッグしても見回せる
    ///          Q／E でも回せる ／ ホイールで近づく・離れる ／ R で視点をもとに戻す
    ///  - 移動：地面を左クリック（ドラッグせずに離す）でそこまで歩く ／ WASD・矢印キー（Shift で速く）
    /// カメラはなめらかに追従し、段差や木・街灯でガクッと動かないようにしている。
    /// 画面（パネル）を開いている間は移動しない（仕様 FR-202／315）。
    /// </summary>
    [RequireComponent(typeof(CharacterController))]
    public class PlayerWalker : MonoBehaviour
    {
        public Camera cam;
        /// <summary>プレイヤーのアバター（見た目）</summary>
        public Transform body;
        public float BodyYaw => bodyYaw;
        public float WalkingSpeed => planarVel.magnitude;
        internal Vector3 PlazaPosition => transform.position + Vector3.up * groundVisualOffset;

        [Header("移動")]
        public float walkSpeed = 3.2f;
        public float runSpeed = 6f;
        public float jumpHeight = 0.8f;
        public float gravity = -20f;

        [Header("視点（三人称）")]
        public float lookSensitivity = 1.2f;
        public float keyTurnSpeed = 70f;
        public float cameraDistance = 5f;
        public float minDistance = 2.5f, maxDistance = 9f;
        public float pivotHeight = 1.6f;
        public float minPitch = -10f, maxPitch = 60f;
        [Tooltip("視点の追従のなめらかさ（大きいほど素早い）")]
        public float lookSmoothing = 14f;

        /// <summary>カメラの障害物判定から外すレイヤー（デモ人物など。2 = Ignore Raycast）</summary>
        public const int PeopleLayer = 2;

        CharacterController cc;
        const float StandingHeight = 1.8f, StandingRadius = 0.35f, StandingSkinWidth = 0.05f;
        float bodyHeightScale = 1f, groundVisualOffset;
        Vector3 spawnPos;
        float spawnYaw;
        float yaw, pitch = 15f, vy;           // 目標の向き
        float camYaw, camPitch = 15f;          // 実際のカメラの向き（なめらかに追従）
        float bodyYaw, stride, strideAmount, camDist, smoothDistance;
        Vector3 planarVel, smoothPivot;
        Vector2 seatCameraOffset;
        bool pivotInit;
        const float CameraRadius = 0.2f, CameraOcclusionDelay = 0.25f, CameraOcclusionApproachSpeed = 6f;
        Collider cameraOccluder;
        float cameraOcclusionTime;
        const float CameraPitchStep = 5f, CameraPitchSearchRange = 25f, CameraPitchReturnSpeed = 25f;
        Animator bodyAnimator;
        ImportedAvatar importedBody;
        bool hasVertParam, hasIsJumpParam, hasSittingParam;
        RuntimeAnimatorController standingController;
        Transform cachedBody;
        PersonAnimator bodyPersonAnimator;
        bool isSitting;
        bool isJumping;
        Vector3? sitStandPos;
        float sitStandYaw;
        float? sitSurfaceY;
        enum SeatPhase { None, Turning, Lowering, Rising }
        SeatPhase seatPhase;
        const float SeatTurnDuration = 0.2f, SeatMoveDuration = 0.65f;
        float seatElapsed, seatWeight, seatStartYaw, standingHipOffset;
        Vector3 seatStart, seatTarget, seatFloor;
        public bool IsSeatTransitioning => seatPhase != SeatPhase.None;

        // ドラッグで見回す
        bool pressing, dragging;
        Vector2 pressPos;
        public static bool FreeLook { get; private set; }
        /// <summary>マウスを固定して見回すモードにしたいか（既定：オフ）。パネルを開いている間だけ自動でカーソルを出す</summary>
        public static bool LookWanted = false;
        /// <summary>直前のマウス操作がドラッグ（見回し）だった → クリック移動にしない</summary>
        public bool LastPressWasDrag { get; private set; }
        /// <summary>このフレームのクリックは「見回しモードにもどる」ために使った（撃つ・歩くに使わない）</summary>
        public bool ClickConsumed { get; private set; }

        // 戦闘モードの肩ごしの視点
        float shoulder;
        float baseFov = -1f;

        // クリック移動
        Vector3? autoTarget;
        float autoStuck;
        Vector3 lastPos;
        System.Action onArrive;
        float autoArrivalDistance = 0.6f, seatApproachStepOffset;
        bool approachingSeat;
        float cameraPitchOffset;
        readonly RaycastHit[] cameraHits = new RaycastHit[8];
        readonly Collider[] cameraOverlaps = new Collider[8];
        Collider seatCollider;
        float measuredSeatY, seatFrontEdge, standingSeatScale;

        public bool AutoMoving => autoTarget.HasValue;
        public float Yaw => yaw;
        /// <summary>ベンチなどに座っているか</summary>
        public bool IsSitting => isSitting;

        void Awake()
        {
            LookWanted = false;
            cc = GetComponent<CharacterController>();
            cc.height = StandingHeight;
            cc.radius = StandingRadius;
            cc.center = Vector3.up * (StandingHeight * 0.5f);
            cc.stepOffset = 0.5f;
            cc.slopeLimit = 50f;
            cc.skinWidth = StandingSkinWidth;
            camDist = smoothDistance = cameraDistance;
        }

        public void Place(Vector3 pos, float yawDeg)
        {
            spawnPos = pos;
            spawnYaw = yawDeg;
            Teleport(pos, yawDeg);
        }

        public void Teleport(Vector3 pos, float yawDeg)
        {
            seatPhase = SeatPhase.None;
            seatWeight = 0f;
            isJumping = false;
            if (isSitting)
            {
                isSitting = false;
                ApplySittingState(false);
            }
            if (cc == null) cc = GetComponent<CharacterController>();
            cc.enabled = false;
            transform.position = pos;
            cc.enabled = true;
            yaw = camYaw = bodyYaw = yawDeg;
            pitch = camPitch = 15f;
            vy = 0f;
            planarVel = Vector3.zero;
            pivotInit = false;
            seatCameraOffset = Vector2.zero;
            cameraOccluder = null;
            cameraOcclusionTime = 0f;
            cameraPitchOffset = 0f;
            StopAuto();
        }

        /// <summary>指定した場所まで歩く。着いたら onArrived を呼ぶ。</summary>
        public void MoveTo(Vector3 target, System.Action onArrived = null)
        {
            if (IsSeatTransitioning) return;
            if (isSitting) { StandUp(); if (!IsSeatTransitioning) return; }
            StopAuto();
            autoTarget = target;
            autoArrivalDistance = 0.6f;
            onArrive = onArrived;
            autoStuck = 0f;
            lastPos = transform.position;
        }

        public void MoveToSeat(Vector3 target, System.Action onArrived)
        {
            if (isSitting || IsSeatTransitioning) return;
            MoveTo(target, onArrived);
            // Seat waypoints need tighter arrival bounds so a turn cannot cut across the bench.
            autoArrivalDistance = 0.15f;
            approachingSeat = true;
            seatApproachStepOffset = cc.stepOffset;
            cc.stepOffset = 0f;
        }

        public void StopAuto()
        {
            if (approachingSeat && cc != null) cc.stepOffset = seatApproachStepOffset;
            approachingSeat = false;
            autoTarget = null;
            onArrive = null;
        }

        /// <summary>地面に立っているときにジャンプを始める。</summary>
        public void TryJump()
        {
            if (isSitting || IsSeatTransitioning || !cc.isGrounded) return;
            vy = Mathf.Sqrt(jumpHeight * -2f * gravity);
            isJumping = true;
        }

        /// <summary>ベンチに座る。seatWorldPos は足元の床面座標、seatYaw は座ったときに向く方向（度）。座面の高さではなく床面を渡す。</summary>
        public void Sit(Vector3 seatWorldPos, float seatYaw, Vector3? standWorldPos = null, float? surfaceY = null)
        {
            if (isSitting || IsSeatTransitioning) return;
            StopAuto();
            if (cc == null) cc = GetComponent<CharacterController>();
            ApplySittingState(false);
            standingHipOffset = StandingHipHeight();
            cc.enabled = false;
            standingSeatScale = importedBody != null ? importedBody.V3HeightScale : 1f;
            measuredSeatY = surfaceY.GetValueOrDefault();
            seatFrontEdge = 0f;
            seatCollider = null;
            if (surfaceY.HasValue && importedBody != null && importedBody.HasV3Appearance)
            {
                Vector3 forward = Quaternion.Euler(0f, seatYaw, 0f) * Vector3.forward;
                seatCollider = BenchSeat.MeasureSeat(seatWorldPos, forward, surfaceY.Value, out measuredSeatY, out seatFrontEdge);
            }
            seatStart = transform.position;
            seatTarget = seatFloor = seatWorldPos;
            seatStartYaw = bodyYaw;
            seatElapsed = seatWeight = 0f;
            seatPhase = SeatPhase.Turning;
            isSitting = true;
            isJumping = false;
            sitSurfaceY = surfaceY;
            sitStandPos = standWorldPos;
            sitStandYaw = seatYaw;
            planarVel = Vector3.zero;
            vy = 0f;
            strideAmount = 0f;
        }

        /// <summary>ベンチから立ち上がる。</summary>
        public void StandUp()
        {
            if (!isSitting || IsSeatTransitioning) return;
            if (cc == null) cc = GetComponent<CharacterController>();
            Vector3 standPosition = sitStandPos.HasValue && IsSeatExitClear(sitStandPos.Value + Vector3.up * 0.05f)
                ? sitStandPos.Value + Vector3.up * 0.05f
                : FindSeatExit();
            // If every exit is blocked, remain seated instead of standing inside the bench.
            if ((standPosition - transform.position).sqrMagnitude < 0.01f) return;
            cc.enabled = false;
            seatStart = transform.position;
            seatTarget = standPosition;
            seatElapsed = 0f;
            seatWeight = 1f;
            seatPhase = SeatPhase.Rising;
            planarVel = Vector3.zero;
            vy = 0f;
        }

        float StandingHipHeight()
        {
            if (importedBody != null && importedBody.HasV3Appearance)
            {
                var avatar = body.GetComponentInChildren<MiraifuRuntimeAvatar>();
                if (avatar != null && avatar.TryGetHipPosition(out var hip)) return hip.y - transform.position.y;
            }
            if (bodyAnimator == null || !bodyAnimator.isHuman) return 0.9f;
            var left = bodyAnimator.GetBoneTransform(HumanBodyBones.LeftUpperLeg);
            var right = bodyAnimator.GetBoneTransform(HumanBodyBones.RightUpperLeg);
            return left != null && right != null ? (left.position.y + right.position.y) * 0.5f - transform.position.y : 0.9f;
        }

        void AdvanceSeatTransition(float dt)
        {
            seatElapsed += dt;
            float duration = seatPhase == SeatPhase.Turning ? SeatTurnDuration : SeatMoveDuration;
            float t = Mathf.Clamp01(seatElapsed / duration);
            float eased = Mathf.SmoothStep(0f, 1f, t);
            if (seatPhase == SeatPhase.Turning)
            {
                bodyYaw = Mathf.LerpAngle(seatStartYaw, sitStandYaw, eased);
                if (t < 1f) return;
                seatPhase = SeatPhase.Lowering; seatElapsed = 0f;
                ApplySittingState(true);
                return;
            }
            seatWeight = seatPhase == SeatPhase.Lowering ? eased : 1f - eased;
            // Bend before moving onto the seat; on exit, leave it before straightening.
            float travel = seatPhase == SeatPhase.Lowering
                ? Mathf.SmoothStep(0f, 1f, Mathf.Clamp01((t - 0.2f) / 0.8f))
                : Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(t / 0.8f));
            MoveBetweenSeatPositions(Vector3.Lerp(seatStart, seatTarget, travel));
            if (t < 1f) return;
            bool stoodUp = seatPhase == SeatPhase.Rising;
            seatPhase = SeatPhase.None;
            if (stoodUp)
            {
                isSitting = false; sitSurfaceY = null; seatWeight = 0f;
                ApplySittingState(false); cc.enabled = true; vy = -2f;
            }
            else { seatWeight = 1f; cc.enabled = true; }
        }

        void AlignSeatVisual()
        {
            if (!sitSurfaceY.HasValue || seatPhase == SeatPhase.Turning) return;
            if (!IsSeatTransitioning) { BenchSeat.AlignVisual(body, bodyAnimator, sitSurfaceY.Value); return; }
            if (bodyAnimator == null || !bodyAnimator.isHuman) return;
            var left = bodyAnimator.GetBoneTransform(HumanBodyBones.LeftUpperLeg);
            var right = bodyAnimator.GetBoneTransform(HumanBodyBones.RightUpperLeg);
            if (left == null || right == null) return;
            float clearance = 0.08f * bodyAnimator.humanScale * Mathf.Abs(bodyAnimator.transform.lossyScale.y);
            float desiredOffset = Mathf.Lerp(standingHipOffset, sitSurfaceY.Value - seatFloor.y + clearance, seatWeight);
            body.position += Vector3.up * (transform.position.y + desiredOffset - (left.position.y + right.position.y) * 0.5f);
        }

        bool AlignV3Seat(MiraifuRuntimeAvatar avatar)
        {
            if (!avatar.TryGetSeatShape(seatWeight, out var hip, out var support, out var shins,
                out var lowerBack, out var upperBack))
                return false;

            const float cushionClearance = .005f;
            Vector3 root = transform.position;
            Vector3 forward = Quaternion.Euler(0f, sitStandYaw, 0f) * Vector3.forward;
            float seatLift = measuredSeatY + cushionClearance - support.y;
            Vector3 atSeat = seatFloor - root;
            atSeat.y = seatLift;
            float forwardOffset = Mathf.Max(BenchSeat.BackrestClearance(seatCollider, seatFloor, forward, lowerBack + atSeat),
                BenchSeat.BackrestClearance(seatCollider, seatFloor, forward, upperBack + atSeat));
            if (seatFrontEdge > 0f)
            {
                float shinOffset = seatFrontEdge + .01f - Vector3.Dot(shins - root, forward);
                float supportedOffset = seatFrontEdge - .06f * bodyHeightScale - Vector3.Dot(hip - root, forward);
                forwardOffset = Mathf.Clamp(Mathf.Max(forwardOffset, shinOffset), 0f, Mathf.Max(0f, supportedOffset));
            }

            float standingHip = standingHipOffset * bodyHeightScale / standingSeatScale;
            float seatedHip = hip.y + seatLift - seatFloor.y;
            float lift = root.y + Mathf.Lerp(standingHip, seatedHip, seatWeight) - hip.y;
            body.position += Vector3.up * lift + forward * (forwardOffset * seatWeight);
            return true;
        }

        static readonly Vector3[] SeatExitOffsets =
        {
            new Vector3(0f, 0f, 0.75f),
            new Vector3(-0.75f, 0f, 0.45f),
            new Vector3(0.75f, 0f, 0.45f),
            new Vector3(-1.05f, 0f, 0.25f),
            new Vector3(1.05f, 0f, 0.25f),
        };

        Vector3 FindSeatExit()
        {
            Vector3 seat = transform.position + Vector3.up * 0.05f;
            var facing = Quaternion.Euler(0f, sitStandYaw, 0f);
            foreach (var offset in SeatExitOffsets)
            {
                Vector3 candidate = seat + facing * offset;
                if (IsSeatExitClear(candidate))
                    return candidate;
            }

            return seat;
        }

        bool IsSeatExitClear(Vector3 position)
        {
            Vector3 halfSegment = Vector3.up * Mathf.Max(0f, cc.height * 0.5f - cc.radius);
            float radius = Mathf.Max(0.01f, cc.radius - cc.skinWidth);
            Vector3 center = position + cc.center;
            return !Physics.CheckCapsule(center - halfSegment, center + halfSegment, radius, ~(1 << PeopleLayer), QueryTriggerInteraction.Ignore);
        }

        void MoveBetweenSeatPositions(Vector3 position)
        {
            if (pivotInit)
            {
                Vector3 shift = transform.position - position;
                seatCameraOffset += new Vector2(shift.x, shift.z);
            }
            transform.position = position;
        }

        void ApplySittingState(bool sitting)
        {
            SyncBodyAnimator();
            SetBodySitting(sitting);
            if (!sitting && body != null) body.localPosition = Vector3.zero;
        }

        void SetBodySitting(bool sitting)
        {
            if (bodyPersonAnimator != null) bodyPersonAnimator.sitting = sitting;
            if (importedBody != null)
            {
                importedBody.UpdateMotion(planarVel.magnitude, sitting, isJumping);
                return;
            }
            if (bodyAnimator == null) return;

            if (!sitting && standingController != null)
            {
                RestoreStandingController();
                return;
            }

            if (hasSittingParam)
            {
                bodyAnimator.SetBool("Sitting", sitting);
                return;
            }

            if (!sitting || standingController != null || !bodyAnimator.isHuman || bodyAnimator.runtimeAnimatorController == null) return;
            var seatedController = Resources.Load<RuntimeAnimatorController>("FutureCityAvatars/WorldAvatar");
            if (seatedController == null) return;

            standingController = bodyAnimator.runtimeAnimatorController;
            bodyAnimator.runtimeAnimatorController = seatedController;
            bodyAnimator.SetBool("Sitting", true);
            bodyAnimator.Play("Base Layer.Sit", 0, 0f);
        }

        void RestoreStandingController()
        {
            if (standingController == null) return;
            if (bodyAnimator != null) bodyAnimator.runtimeAnimatorController = standingController;
            standingController = null;
        }

        /// <summary>視点をもとに戻す（自分の後ろから少し見下ろす）</summary>
        public void ResetView()
        {
            yaw = bodyYaw;
            pitch = 15f;
            cameraDistance = 5f;
        }

        public static void SetFreeLook(bool on)
        {
            FreeLook = on;
            Cursor.lockState = on ? CursorLockMode.Locked : CursorLockMode.None;
            Cursor.visible = !on;
        }

        void OnApplicationFocus(bool focused)
        {
            if (focused) return;
            LookWanted = false;
            SetFreeLook(false);
            planarVel = Vector3.zero;
            pressing = dragging = false;
        }

        void OnDisable()
        {
            if (FreeLook) SetFreeLook(false);
        }

        void Update()
        {
            if (IsSeatTransitioning) { AdvanceSeatTransition(Time.deltaTime); return; }
            // パネルを開いている間は止まる（文字入力と移動が混ざらない）。カーソルを出してボタンを押せるようにする
            ClickConsumed = false;
            if (MiraiWorld.UIOpen)
            {
                if (FreeLook) SetFreeLook(false);
                planarVel = Vector3.zero;
                strideAmount = 0f;
                pressing = dragging = false;
                return;
            }
            float dt = Time.deltaTime;

            // 通常はドラッグ操作。Vで明示的に固定し、Escまたはブラウザでの解除を尊重する。
            if (FreeLook && Cursor.lockState != CursorLockMode.Locked)
            { LookWanted = false; SetFreeLook(false); }
            if (InputBridge.Down(FKey.Escape) && LookWanted) LookWanted = false;
            else if (InputBridge.Down(FKey.V)) LookWanted = !LookWanted;
            bool down = InputBridge.LeftMouseDown || InputBridge.RightMouseDown;
            if (FreeLook != LookWanted) SetFreeLook(LookWanted);

            Vector2 md = InputBridge.MouseDelta;
            if (down && (FreeLook || !MiraiWorld.PointerOverUI))
            {
                pressing = true;
                dragging = false;
                pressPos = InputBridge.MousePosition;
            }
            bool held = InputBridge.LeftMouse || InputBridge.RightMouse;
            if (FreeLook)
            {
                Look(md);   // ボタンを押さなくても、マウスを動かすだけで見回す
            }
            else if (pressing && held)
            {
                if (!dragging && (InputBridge.MousePosition - pressPos).sqrMagnitude > 36f) dragging = true; // 6px 以上動いたらドラッグ
                if (dragging || InputBridge.RightMouse) Look(md);
            }
            if (pressing && !held)
            {
                LastPressWasDrag = !FreeLook && dragging;
                pressing = dragging = false;
            }
            if (InputBridge.Held(FKey.Q)) yaw -= keyTurnSpeed * dt;
            if (InputBridge.Held(FKey.E) && !MiraiWorld.PromptVisible && !CombatSystem.Active) yaw += keyTurnSpeed * dt;   // 戦闘モードの E はパンチ
            float sc = InputBridge.Scroll;
            if (sc != 0f && !MiraiWorld.PointerOverUI)
                cameraDistance = Mathf.Clamp(cameraDistance - sc * 0.7f, minDistance, maxDistance);
            if (InputBridge.Down(FKey.R)) ResetView();

            if (isSitting)
            {
                bool standIntent = InputBridge.Held(FKey.W) || InputBridge.Held(FKey.Up) ||
                                   InputBridge.Held(FKey.S) || InputBridge.Held(FKey.Down) ||
                                   InputBridge.Held(FKey.A) || InputBridge.Held(FKey.Left) ||
                                   InputBridge.Held(FKey.D) || InputBridge.Held(FKey.Right) ||
                                   InputBridge.Down(FKey.Space);
                if (standIntent) StandUp();
            }

            if (!isSitting)
            {
                // ---- 移動：キー（カメラの向き基準）
                var flatRot = Quaternion.Euler(0f, camYaw, 0f);
                Vector3 fwd = flatRot * Vector3.forward, right = flatRot * Vector3.right;
                Vector3 input = Vector3.zero;
                if (InputBridge.Held(FKey.W) || InputBridge.Held(FKey.Up)) input += fwd;
                if (InputBridge.Held(FKey.S) || InputBridge.Held(FKey.Down)) input -= fwd;
                if (InputBridge.Held(FKey.D) || InputBridge.Held(FKey.Right)) input += right;
                if (InputBridge.Held(FKey.A) || InputBridge.Held(FKey.Left)) input -= right;

                if (input.sqrMagnitude > 0.01f) StopAuto();
                else if (autoTarget.HasValue)
                {
                    Vector3 to = autoTarget.Value - transform.position;
                    to.y = 0f;
                    if (to.magnitude < autoArrivalDistance)
                    {
                        var cb = onArrive;
                        StopAuto();
                        cb?.Invoke();
                        if (isSitting) return;
                    }
                    else
                    {
                        input = to.normalized;
                        // 近づいたら減速して、ぴたっと止まる
                        if (to.magnitude < 1.5f) input *= Mathf.Clamp01(to.magnitude / 1.5f) + 0.25f;
                        if ((transform.position - lastPos).sqrMagnitude < 0.0004f) autoStuck += dt; else autoStuck = 0f;
                        lastPos = transform.position;
                        if (autoStuck > 1.5f) StopAuto();
                    }
                }

                float speed = InputBridge.Held(FKey.Shift) ? runSpeed : walkSpeed;
                if (CombatSystem.Aiming) speed = walkSpeed * 0.6f;   // ねらっている間はゆっくり
                Vector3 target = input.sqrMagnitude > 0.0001f ? Vector3.ClampMagnitude(input, 1f) * speed : Vector3.zero;
                if (input.sqrMagnitude > 1.01f) target = input.normalized * speed;
                // 加速・減速をなめらかに（指数補間）
                float k = 1f - Mathf.Exp(-(cc.isGrounded ? 10f : 2.5f) * dt);
                planarVel = Vector3.Lerp(planarVel, target, k);

                if (cc.isGrounded && vy < 0f) vy = -2f;
                if (InputBridge.Down(FKey.Space)) TryJump();
                if (isJumping) MoveJump(dt);
                else
                {
                    vy += gravity * dt;
                    cc.Move((planarVel + Vector3.up * vy) * dt);
                }
                if (vy <= 0f && cc.isGrounded) isJumping = false;

                // 戦闘モードでは照準の方向、通常は進む方向へなめらかに回す
                float sp = planarVel.magnitude;
                if (CombatSystem.Active)
                    bodyYaw = Mathf.LerpAngle(bodyYaw, camYaw, 1f - Mathf.Exp(-14f * dt));
                else if (sp > 0.3f)
                {
                    float want = Mathf.Atan2(planarVel.x, planarVel.z) * Mathf.Rad2Deg;
                    bodyYaw = Mathf.LerpAngle(bodyYaw, want, 1f - Mathf.Exp(-10f * dt));
                }
                bool moving = cc.isGrounded && sp > 0.4f;
                strideAmount = Mathf.Lerp(strideAmount, moving ? 1f : 0f, 1f - Mathf.Exp(-6f * dt));
                if (moving) stride += dt * sp * 2.4f;

                if (transform.position.y < -20f) Teleport(spawnPos, spawnYaw);
            }
        }

        void MoveJump(float dt)
        {
            // Sweep both sides of the apex so a long frame still checks collisions at the top.
            if (vy > 0f && vy + gravity * dt < 0f)
            {
                float ascentTime = -vy / gravity;
                MoveJumpStep(ascentTime);
                dt -= ascentTime;
            }
            MoveJumpStep(dt);
        }

        void MoveJumpStep(float dt)
        {
            // Use the average vertical speed over the step under constant gravity.
            float nextSpeed = vy + gravity * dt;
            float rise = (vy + nextSpeed) * 0.5f * dt;
            vy = nextSpeed;
            var collisions = cc.Move(planarVel * dt + Vector3.up * rise);
            if ((collisions & CollisionFlags.Above) != 0 && vy > 0f) vy = 0f;
        }

        void Look(Vector2 md)
        {
            yaw += md.x * lookSensitivity;
            float lo = CombatSystem.Active ? -40f : minPitch;   // 戦闘モードでは上もねらえる
            pitch = Mathf.Clamp(pitch - md.y * lookSensitivity, lo, maxPitch);
        }

        void SyncBodyAnimator()
        {
            if (body == cachedBody && (bodyAnimator == null || bodyAnimator.isActiveAndEnabled)) return;
            RestoreStandingController();
            cachedBody = body;
            importedBody = body != null ? body.GetComponent<ImportedAvatar>() : null;
            bodyAnimator = body != null ? body.GetComponentInChildren<Animator>() : null;
            bodyPersonAnimator = body != null ? body.GetComponentInChildren<PersonAnimator>(true) : null;
            hasVertParam = false;
            hasIsJumpParam = false;
            hasSittingParam = false;
            if (bodyAnimator != null)
            {
                bodyAnimator.applyRootMotion = false;
                foreach (var p in bodyAnimator.parameters)
                {
                    if (p.name == "Vert" && p.type == AnimatorControllerParameterType.Float) hasVertParam = true;
                    if (p.name == "IsJump" && p.type == AnimatorControllerParameterType.Bool) hasIsJumpParam = true;
                    if (p.name == "Sitting" && p.type == AnimatorControllerParameterType.Bool) hasSittingParam = true;
                }
            }
            SetBodySitting(isSitting);
        }

        void SyncBodyHeight()
        {
            float scale = importedBody != null ? importedBody.V3HeightScale : 1f;
            if (scale == bodyHeightScale) return;
            bodyHeightScale = scale;
            // Keep the capsule bottom at the actor root for the motor and the bench floor.
            cc.height = StandingHeight * scale;
            cc.radius = StandingRadius * scale;
            cc.center = Vector3.up * (cc.height * 0.5f);
            cc.skinWidth = StandingSkinWidth * scale;
        }

        void LateUpdate()
        {
            if (cam == null) return;
            float dt = Time.deltaTime;
            SyncBodyAnimator();
            SyncBodyHeight();
            groundVisualOffset = 0f;

            if (body != null)
            {
                if (importedBody != null)
                {
                    body.localPosition = Vector3.zero;
                    body.rotation = Quaternion.Euler(0f, bodyYaw, 0f);
                    if (importedBody.HasV3Appearance && !isSitting && !isJumping && cc.isGrounded)
                    {
                        // PhysX can rest the capsule one skin width above the floor.
                        float reach = cc.skinWidth + 0.02f;
                        var origin = transform.position + Vector3.up * reach;
                        if (Physics.Raycast(origin, Vector3.down, out var floor, reach * 2f,
                            ~(1 << PeopleLayer), QueryTriggerInteraction.Ignore))
                        {
                            groundVisualOffset = reach - floor.distance;
                            body.position += Vector3.up * groundVisualOffset;
                        }
                    }
                    importedBody.UpdateMotion(planarVel.magnitude, isSitting && seatPhase != SeatPhase.Turning, isJumping);
                    if (isSitting && seatPhase != SeatPhase.Turning)
                    {
                        var runtimeAvatar = body.GetComponentInChildren<MiraifuRuntimeAvatar>();
                        if (runtimeAvatar != null) runtimeAvatar.SetSeatBlend(seatWeight);
                        if (sitSurfaceY.HasValue)
                        {
                            if (runtimeAvatar == null || !AlignV3Seat(runtimeAvatar)) AlignSeatVisual();
                            if (runtimeAvatar != null) runtimeAvatar.PlantSeatedFeet(seatFloor.y, seatWeight);
                        }
                    }
                }
                else if (bodyAnimator != null)
                {
                    // ボーンアニメーション（着せ替えアバター等）がある場合：
                    // 足元位置を原点に固定し、進行方向への向き（bodyYaw）のみ適用する
                    body.localPosition = Vector3.zero;
                    body.rotation = Quaternion.Euler(0f, bodyYaw, 0f);

                    float sp = planarVel.magnitude;
                    if (hasVertParam && standingController == null)
                    {
                        float normSpeed = walkSpeed > 0.01f ? sp / walkSpeed : sp / 3.2f;
                        bodyAnimator.SetFloat("Vert", sp > 0.05f && !isSitting ? Mathf.Clamp01(normSpeed) : 0f, 0.12f, dt);
                    }
                    if (hasIsJumpParam && standingController == null)
                    {
                        bodyAnimator.SetBool("IsJump", isJumping);
                    }
                    if (hasSittingParam)
                    {
                        bodyAnimator.SetBool("Sitting", isSitting);
                    }
                    if (bodyPersonAnimator != null) bodyPersonAnimator.sitting = isSitting;
                    if (isSitting && sitSurfaceY.HasValue && (hasSittingParam || standingController != null || bodyPersonAnimator != null))
                        BenchSeat.AlignVisual(body, bodyAnimator, sitSurfaceY.Value);
                }
                else
                {
                    if (isSitting)
                    {
                        body.localPosition = Vector3.zero;
                        body.rotation = Quaternion.Euler(0f, bodyYaw, 0f);
                    }
                    else
                    {
                        float lean = Mathf.Clamp(planarVel.magnitude * 1.2f, 0f, 8f);
                        body.localPosition = Vector3.up * (Mathf.Abs(Mathf.Sin(stride)) * 0.05f * strideAmount);
                        body.rotation = Quaternion.Euler(lean, bodyYaw, Mathf.Sin(stride) * 2f * strideAmount);
                    }
                }
            }

            // 向き：目標に向かってなめらかに追従（マウスの細かな揺れやフレームのばらつきを吸収）
            float lk = 1f - Mathf.Exp(-lookSmoothing * dt);
            camYaw = Mathf.LerpAngle(camYaw, yaw, lk);
            camPitch = Mathf.Lerp(camPitch, pitch, lk);
            // 戦闘モード：肩ごしの近い視点（ねらう間はさらに寄ってズーム）
            bool combat = CombatSystem.Active, aim = combat && CombatSystem.Aiming;
            if (!combat) pitch = Mathf.Max(pitch, minPitch);
            float wantDist = combat ? (aim ? 1.7f : 2.9f) : cameraDistance;
            smoothDistance = Mathf.Lerp(smoothDistance, wantDist, 1f - Mathf.Exp(-8f * dt));
            shoulder = Mathf.Lerp(shoulder, combat ? (aim ? 0.62f : 0.5f) : 0f, 1f - Mathf.Exp(-8f * dt));
            if (baseFov < 0f) baseFov = cam.fieldOfView;
            float wantFov = aim ? baseFov * 0.74f : baseFov;
            if (combat || Mathf.Abs(cam.fieldOfView - baseFov) > 0.01f)
                cam.fieldOfView = Mathf.Abs(cam.fieldOfView - wantFov) < 0.02f ? wantFov : Mathf.Lerp(cam.fieldOfView, wantFov, 1f - Mathf.Exp(-10f * dt));

            // 水平は歩行に追従し、着席・起立時の位置の差と段差の高さはなめらかに吸収する。
            Vector3 rawPivot = transform.position + Vector3.up * (pivotHeight * bodyHeightScale);
            bool hadCameraPosition = pivotInit;
            if (!pivotInit) { smoothPivot = rawPivot; pivotInit = true; }
            float pivotFollow = 1f - Mathf.Exp(-12f * dt);
            smoothPivot.x = rawPivot.x + seatCameraOffset.x;
            smoothPivot.z = rawPivot.z + seatCameraOffset.y;
            smoothPivot.y = Mathf.Lerp(smoothPivot.y, rawPivot.y, pivotFollow);
            seatCameraOffset = Vector2.Lerp(seatCameraOffset, Vector2.zero, pivotFollow);

            var rot = Quaternion.Euler(camPitch, camYaw, 0f);
            Vector3 dir = rot * Vector3.back;

            // 建物・壁があれば手前に寄る。デモ人物は無視し、寄る・離れるともになめらかに
            int mask = ~(1 << PeopleLayer);
            Vector3 pivot = smoothPivot;
            if (shoulder > 0.01f)
            {
                // 肩ごし：注視点を右へずらす（右に壁があれば、ずらす量を減らす）
                Vector3 right = rot * Vector3.right;
                float sh = shoulder;
                if (CastCamera(smoothPivot, 0.15f, right, shoulder, mask, out var sideHit))
                    sh = Mathf.Max(0f, sideHit.distance - 0.05f);
                pivot = smoothPivot + right * sh;
            }
            float allowed = smoothDistance;
            float clearance = smoothDistance;
            bool obstructed = CastCamera(pivot, CameraRadius, dir, smoothDistance, mask, out var hit);
            bool needsPitchClearance = obstructed && hit.distance - 0.1f < minDistance;
            if (!combat && (needsPitchClearance || cameraPitchOffset != 0f) &&
                TryGetClearCameraPitch(pivot, mask, hadCameraPosition, needsPitchClearance, dt, out var clearRotation))
            {
                rot = clearRotation;
                dir = rot * Vector3.back;
                obstructed = false;
            }
            else
            {
                cameraPitchOffset = 0f;
            }
            var occluder = obstructed ? hit.collider : null;
            if (cameraOccluder != occluder) cameraOcclusionTime = 0f;
            cameraOccluder = occluder;
            if (obstructed)
            {
                clearance = Mathf.Max(0.6f, hit.distance - 0.1f);
                // Passing columns can briefly block the avatar while the camera itself has room.
                cameraOcclusionTime += dt;
                if (cameraOcclusionTime >= CameraOcclusionDelay) allowed = clearance;
            }
            float rate = allowed < camDist ? 18f : 4f;
            float nextDistance = Mathf.Lerp(camDist, allowed, 1f - Mathf.Exp(-rate * dt));
            if (allowed < smoothDistance)
                nextDistance = Mathf.Max(nextDistance, camDist - CameraOcclusionApproachSpeed * dt);
            if (obstructed && nextDistance > clearance &&
                CameraWouldHitObstacle(pivot + dir * nextDistance, hadCameraPosition, mask))
                nextDistance = clearance;
            camDist = nextDistance;

            cam.transform.SetPositionAndRotation(pivot + dir * camDist, rot);
            if (body != null) body.gameObject.SetActive(camDist > 0.9f);
        }

        bool TryGetClearCameraPitch(Vector3 pivot, int mask, bool hadCameraPosition, bool blocked, float dt, out Quaternion rotation)
        {
            // A small change in pitch can keep the avatar framed under an overhang.
            float returning = Mathf.MoveTowards(cameraPitchOffset, 0f, CameraPitchReturnSpeed * dt);
            if (!blocked && TryCameraPitch(pivot, returning, mask, hadCameraPosition, out rotation))
                return true;
            if (cameraPitchOffset != 0f && TryCameraPitch(pivot, cameraPitchOffset, mask, hadCameraPosition, out rotation))
                return true;

            for (float angle = CameraPitchStep; angle <= CameraPitchSearchRange; angle += CameraPitchStep)
            {
                if (TryCameraPitch(pivot, -angle, mask, hadCameraPosition, out rotation) ||
                    TryCameraPitch(pivot, angle, mask, hadCameraPosition, out rotation))
                    return true;
            }
            rotation = Quaternion.identity;
            return false;
        }

        bool TryCameraPitch(Vector3 pivot, float offset, int mask, bool hadCameraPosition, out Quaternion rotation)
        {
            float angle = Mathf.Clamp(camPitch + offset, minPitch, maxPitch);
            rotation = Quaternion.Euler(angle, camYaw, 0f);
            Vector3 direction = rotation * Vector3.back;
            if (CastCamera(pivot, CameraRadius, direction, smoothDistance, mask, out _) ||
                CameraWouldHitObstacle(pivot + direction * smoothDistance, hadCameraPosition, mask))
                return false;
            cameraPitchOffset = angle - camPitch;
            return true;
        }

        bool IsCameraObstacle(Collider collider)
        {
            return collider != cc && !collider.transform.IsChildOf(transform);
        }

        bool CastCamera(Vector3 origin, float radius, Vector3 direction, float distance, int mask, out RaycastHit nearest)
        {
            int count = Physics.SphereCastNonAlloc(origin, radius, direction, cameraHits, distance, mask, QueryTriggerInteraction.Ignore);
            var hits = cameraHits;
            if (count == hits.Length)
            {
                hits = Physics.SphereCastAll(origin, radius, direction, distance, mask, QueryTriggerInteraction.Ignore);
                count = hits.Length;
            }
            nearest = default;
            float closestDistance = float.PositiveInfinity;
            for (int i = 0; i < count; ++i)
            {
                var hit = hits[i];
                if (hit.distance >= closestDistance || !IsCameraObstacle(hit.collider)) continue;
                nearest = hit;
                closestDistance = hit.distance;
            }
            return closestDistance < float.PositiveInfinity;
        }

        bool CameraWouldHitObstacle(Vector3 position, bool hadCameraPosition, int mask)
        {
            int count = Physics.OverlapSphereNonAlloc(position, CameraRadius, cameraOverlaps, mask, QueryTriggerInteraction.Ignore);
            var overlaps = cameraOverlaps;
            if (count == overlaps.Length)
            {
                overlaps = Physics.OverlapSphere(position, CameraRadius, mask, QueryTriggerInteraction.Ignore);
                count = overlaps.Length;
            }
            for (int i = 0; i < count; ++i)
                if (IsCameraObstacle(overlaps[i])) return true;
            if (!hadCameraPosition) return false;
            Vector3 travel = position - cam.transform.position;
            float distance = travel.magnitude;
            return distance > 0.0001f && CastCamera(cam.transform.position, CameraRadius, travel / distance, distance, mask, out _);
        }
    }
}

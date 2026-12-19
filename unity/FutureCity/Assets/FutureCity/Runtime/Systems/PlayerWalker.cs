using UnityEngine;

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
        internal bool HasFootContact => isActiveAndEnabled && !isSitting && !isJumping && cc.isGrounded && bodyVisible;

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
        Vector3 spawnPos;
        float spawnYaw;
        float yaw, pitch = 15f, vy;           // 目標の向き
        float camYaw, camPitch = 15f;          // 実際のカメラの向き（なめらかに追従）
        float bodyYaw, stride, strideAmount, camDist, smoothDistance;
        Vector3 planarVel, smoothPivot;
        Vector2 seatCameraOffset;
        bool pivotInit;
        Animator bodyAnimator;
        ImportedAvatar importedBody;
        bool hasVertParam, hasIsJumpParam, hasSittingParam;
        RuntimeAnimatorController standingController;
        Transform cachedBody;
        PersonAnimator bodyPersonAnimator;
        int cachedAppearanceVersion = -1;
        bool bodyVisible = true;
        Renderer[] cachedBodyRenderers;
        Transform cachedBodyRenderersOwner;
        public bool IsJumping => isJumping;
        public void PauseForModal()
        {
            StopAuto();
            ClearVirtualInput();
            LookWanted = false;
            SetFreeLook(false);
            planarVel = Vector3.zero;
            pressing = dragging = false;
        }
        bool isSitting;
        bool isJumping;
        Vector3? sitStandPos;
        float sitStandYaw;
        float? sitSurfaceY;

        // 画面上の「かんたん操作パッド」からの仮想入力（キーボード・マウス操作と共存）
        Vector2 virtualMove;
        float virtualTurn;
        bool virtualSprint;
        bool virtualJumpQueued;

        public void SetVirtualInput(float moveX, float moveY, float turn, bool sprint)
        {
            if (float.IsNaN(moveX) || float.IsInfinity(moveX)) moveX = 0f;
            if (float.IsNaN(moveY) || float.IsInfinity(moveY)) moveY = 0f;
            if (float.IsNaN(turn) || float.IsInfinity(turn)) turn = 0f;
            var v = new Vector2(Mathf.Clamp(moveX, -1f, 1f), Mathf.Clamp(moveY, -1f, 1f));
            if (v.sqrMagnitude > 1f) v.Normalize();
            virtualMove = v;
            virtualTurn = Mathf.Clamp(turn, -1f, 1f);
            virtualSprint = sprint;
        }

        public void QueueVirtualJump()
        {
            virtualJumpQueued = true;
        }

        public void ClearVirtualInput()
        {
            virtualMove = Vector2.zero;
            virtualTurn = 0f;
            virtualSprint = false;
            virtualJumpQueued = false;
        }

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

        // 広場入場シネマティック・フライインカメラ
        bool flyInActive;
        float flyInElapsed;
        float flyInDuration = 2.2f;

        public void BeginEntryFlyIn(float duration = 2.2f)
        {
            flyInDuration = Mathf.Max(0.4f, duration);
            flyInElapsed = 0f;
            flyInActive = true;
        }

        public void CancelEntryFlyIn()
        {
            flyInActive = false;
        }

        // クリック移動
        Vector3? autoTarget;
        float autoStuck;
        Vector3 lastPos;
        System.Action onArrive;

        public bool AutoMoving => autoTarget.HasValue;
        public float Yaw => yaw;
        /// <summary>ベンチなどに座っているか</summary>
        public bool IsSitting => isSitting;

        void Awake()
        {
            LookWanted = false;
            cc = GetComponent<CharacterController>();
            cc.height = 1.8f;
            cc.radius = 0.35f;
            cc.stepOffset = 0.5f;
            cc.slopeLimit = 50f;
            cc.skinWidth = 0.05f;
            // The controller rests one skin width above a flat collider. Keep
            // the shared pose origin at the soles, including remote avatars.
            cc.center = Vector3.up * (cc.height * 0.5f + cc.skinWidth);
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
            StopAuto();
        }

        /// <summary>指定した場所まで歩く。着いたら onArrived を呼ぶ。</summary>
        public void MoveTo(Vector3 target, System.Action onArrived = null)
        {
            if (isSitting) StandUp();
            autoTarget = target;
            onArrive = onArrived;
            autoStuck = 0f;
            lastPos = transform.position;
        }

        public void StopAuto()
        {
            autoTarget = null;
            onArrive = null;
        }

        /// <summary>地面に立っているときにジャンプを始める。</summary>
        public void TryJump()
        {
            if (isSitting || !cc.isGrounded) return;
            vy = Mathf.Sqrt(jumpHeight * -2f * gravity);
            isJumping = true;
        }

        /// <summary>ベンチに座る。seatWorldPos は足元の床面座標、seatYaw は座ったときに向く方向（度）。座面の高さではなく床面を渡す。</summary>
        public void Sit(Vector3 seatWorldPos, float seatYaw, Vector3? standWorldPos = null, float? surfaceY = null)
        {
            if (isSitting) StandUp();
            StopAuto();
            if (cc == null) cc = GetComponent<CharacterController>();
            cc.enabled = false;
            MoveBetweenSeatPositions(seatWorldPos);
            cc.enabled = true;

            isSitting = true;
            isJumping = false;
            sitSurfaceY = surfaceY;
            sitStandPos = standWorldPos;
            sitStandYaw = seatYaw;
            planarVel = Vector3.zero;
            vy = 0f;
            bodyYaw = seatYaw;
            strideAmount = 0f;
            ApplySittingState(true);
        }

        /// <summary>ベンチから立ち上がる。</summary>
        public void StandUp()
        {
            if (!isSitting) return;
            isSitting = false;
            ApplySittingState(false);
            if (cc == null) cc = GetComponent<CharacterController>();
            cc.enabled = false;
            Vector3 standPosition = sitStandPos.HasValue
                ? sitStandPos.Value
                : FindSeatExit();
            MoveBetweenSeatPositions(standPosition);
            cc.enabled = true;
            planarVel = Vector3.zero;
            vy = -2f;
        }

        static readonly Vector3[] SeatExitOffsets =
        {
            new Vector3(0f, 0f, 0.75f),
            new Vector3(-0.75f, 0f, 0.45f),
            new Vector3(0.75f, 0f, 0.45f),
            new Vector3(0f, 0f, -0.78f),
            new Vector3(-0.85f, 0f, -0.35f),
            new Vector3(0.85f, 0f, -0.35f),
            new Vector3(-1.05f, 0f, 0.25f),
            new Vector3(1.05f, 0f, 0.25f),
        };

        Vector3 FindSeatExit()
        {
            Vector3 seat = transform.position + Vector3.up * 0.05f;
            var facing = Quaternion.Euler(0f, sitStandYaw, 0f);
            Vector3 halfSegment = Vector3.up * Mathf.Max(0f, cc.height * 0.5f - cc.radius);
            float radius = Mathf.Max(0.01f, cc.radius - cc.skinWidth);
            int mask = ~(1 << PeopleLayer);
            foreach (var offset in SeatExitOffsets)
            {
                Vector3 candidate = seat + facing * offset;
                Vector3 center = candidate + cc.center;
                if (!Physics.CheckCapsule(center - halfSegment, center + halfSegment, radius, mask, QueryTriggerInteraction.Ignore))
                    return candidate;
            }

            return seat;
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
            if (virtualMove.sqrMagnitude <= 0.0001f && Mathf.Abs(virtualTurn) <= 0.01f)
                planarVel = Vector3.zero;
            pressing = dragging = false;
        }

        void OnDisable()
        {
            ClearVirtualInput();
            if (FreeLook) SetFreeLook(false);
        }

        void Update()
        {
            // パネルを開いている間は止まる（文字入力と移動が混ざらない）。カーソルを出してボタンを押せるようにする
            ClickConsumed = false;
            if (MiraiWorld.UIOpen)
            {
                ClearVirtualInput();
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
                float dragThresholdSqr = InputBridge.LastPointerWasTouch ? 144f : 36f; // タッチは12px、マウスは6px以上でドラッグ判定
                if (!dragging && (InputBridge.MousePosition - pressPos).sqrMagnitude > dragThresholdSqr) dragging = true;
                if (dragging || InputBridge.RightMouse) { CancelEntryFlyIn(); Look(md); }
            }
            if (pressing && !held)
            {
                LastPressWasDrag = !FreeLook && dragging;
                pressing = dragging = false;
            }
            if (InputBridge.Held(FKey.Q)) { CancelEntryFlyIn(); yaw -= keyTurnSpeed * dt; }
            if (InputBridge.Held(FKey.E) && !MiraiWorld.PromptVisible && !CombatSystem.Active) { CancelEntryFlyIn(); yaw += keyTurnSpeed * dt; }   // 戦闘モードの E はパンチ
            if (Mathf.Abs(virtualTurn) > 0.01f) { CancelEntryFlyIn(); yaw += virtualTurn * keyTurnSpeed * dt; }
            float sc = InputBridge.Scroll;
            if (sc != 0f && !MiraiWorld.PointerOverUI)
            {
                CancelEntryFlyIn();
                cameraDistance = Mathf.Clamp(cameraDistance - sc * 0.7f, minDistance, maxDistance);
            }
            if (InputBridge.Down(FKey.R)) { CancelEntryFlyIn(); ResetView(); }

            if (isSitting)
            {
                bool standIntent = InputBridge.Held(FKey.W) || InputBridge.Held(FKey.Up) ||
                                   InputBridge.Held(FKey.S) || InputBridge.Held(FKey.Down) ||
                                   InputBridge.Held(FKey.A) || InputBridge.Held(FKey.Left) ||
                                   InputBridge.Held(FKey.D) || InputBridge.Held(FKey.Right) ||
                                   InputBridge.Down(FKey.Space) ||
                                   virtualMove.sqrMagnitude > 0.01f ||
                                   virtualJumpQueued;
                if (standIntent)
                {
                    virtualJumpQueued = false;
                    StandUp();
                }
            }

            if (!isSitting)
            {
                // ---- 移動：キー／かんたん操作パッド（カメラの向き基準）
                var flatRot = Quaternion.Euler(0f, camYaw, 0f);
                Vector3 fwd = flatRot * Vector3.forward, right = flatRot * Vector3.right;
                Vector3 input = Vector3.zero;
                if (InputBridge.Held(FKey.W) || InputBridge.Held(FKey.Up)) input += fwd;
                if (InputBridge.Held(FKey.S) || InputBridge.Held(FKey.Down)) input -= fwd;
                if (InputBridge.Held(FKey.D) || InputBridge.Held(FKey.Right)) input += right;
                if (InputBridge.Held(FKey.A) || InputBridge.Held(FKey.Left)) input -= right;
                if (virtualMove.sqrMagnitude > 0.0001f)
                    input += fwd * virtualMove.y + right * virtualMove.x;

                if (input.sqrMagnitude > 0.01f) { CancelEntryFlyIn(); StopAuto(); }
                else if (autoTarget.HasValue)
                {
                    Vector3 to = autoTarget.Value - transform.position;
                    to.y = 0f;
                    if (to.magnitude < 0.6f)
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

                float speed = (InputBridge.Held(FKey.Shift) || virtualSprint) ? runSpeed : walkSpeed;
                if (CombatSystem.Aiming) speed = walkSpeed * 0.6f;   // ねらっている間はゆっくり
                Vector3 target = input.sqrMagnitude > 0.0001f ? Vector3.ClampMagnitude(input, 1f) * speed : Vector3.zero;
                if (input.sqrMagnitude > 1.01f) target = input.normalized * speed;
                // 加速・減速をなめらかに（指数補間）
                float k = 1f - Mathf.Exp(-(cc.isGrounded ? 10f : 2.5f) * dt);
                planarVel = Vector3.Lerp(planarVel, target, k);

                if (cc.isGrounded && vy < 0f) vy = -2f;
                bool jumpPressed = InputBridge.Down(FKey.Space) || virtualJumpQueued;
                virtualJumpQueued = false;
                if (jumpPressed) TryJump();
                vy += gravity * dt;
                cc.Move((planarVel + Vector3.up * vy) * dt);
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

        void Look(Vector2 md)
        {
            yaw += md.x * lookSensitivity;
            float lo = CombatSystem.Active ? -40f : minPitch;   // 戦闘モードでは上もねらえる
            pitch = Mathf.Clamp(pitch - md.y * lookSensitivity, lo, maxPitch);
        }

        void SyncBodyAnimator()
        {
            int appearanceVer = importedBody != null ? importedBody.AppearanceVersion : -1;
            if (body == cachedBody && appearanceVer == cachedAppearanceVersion &&
                (body == null || (bodyAnimator != null && bodyAnimator.isActiveAndEnabled)))
                return;
            RestoreStandingController();
            cachedBody = body;
            importedBody = body != null ? body.GetComponent<ImportedAvatar>() : null;
            cachedAppearanceVersion = importedBody != null ? importedBody.AppearanceVersion : -1;
            bodyAnimator = body != null ? body.GetComponentInChildren<Animator>() : null;
            bodyPersonAnimator = body != null ? body.GetComponentInChildren<PersonAnimator>(true) : null;
            cachedBodyRenderers = null;
            cachedBodyRenderersOwner = null;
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
            if (!bodyVisible) SetBodyVisible(false, true);
        }

        void SetBodyVisible(bool visible, bool force = false)
        {
            if (body == null) return;
            if (!force && visible == bodyVisible && cachedBodyRenderersOwner == body) return;
            bodyVisible = visible;
            if (cachedBodyRenderers == null || cachedBodyRenderersOwner != body)
            {
                cachedBodyRenderers = body.GetComponentsInChildren<Renderer>(true);
                cachedBodyRenderersOwner = body;
            }
            for (int i = 0; i < cachedBodyRenderers.Length; i++)
            {
                if (cachedBodyRenderers[i] != null)
                    cachedBodyRenderers[i].forceRenderingOff = !visible;
            }
        }

        void LateUpdate()
        {
            if (cam == null) return;
            float dt = Time.deltaTime;
            SyncBodyAnimator();

            if (body != null)
            {
                if (importedBody != null)
                {
                    body.localPosition = Vector3.zero;
                    body.rotation = Quaternion.Euler(0f, bodyYaw, 0f);
                    importedBody.UpdateMotion(planarVel.magnitude, isSitting, isJumping);
                    if (isSitting && sitSurfaceY.HasValue)
                        BenchSeat.AlignVisual(body, bodyAnimator, sitSurfaceY.Value);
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
                        body.localPosition = Vector3.zero;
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
            Vector3 rawPivot = transform.position + Vector3.up * pivotHeight;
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
                if (Physics.SphereCast(smoothPivot, 0.15f, right, out RaycastHit sideHit, shoulder, mask, QueryTriggerInteraction.Ignore))
                    sh = Mathf.Max(0f, sideHit.distance - 0.05f);
                pivot = smoothPivot + right * sh;
            }
            float allowed = smoothDistance;
            if (Physics.SphereCast(pivot, 0.2f, dir, out RaycastHit hit, smoothDistance, mask, QueryTriggerInteraction.Ignore))
                allowed = Mathf.Max(0.6f, hit.distance - 0.1f);
            float rate = allowed < camDist ? 22f : 4f;
            camDist = Mathf.Lerp(camDist, allowed, 1f - Mathf.Exp(-rate * dt));
            if (camDist > allowed) camDist = allowed;   // 壁を突き抜けない

            if (flyInActive && !MiraiWorld.UIOpen && !combat)
            {
                flyInElapsed += dt;
                float u = Mathf.Clamp01(flyInElapsed / Mathf.Max(0.01f, flyInDuration));
                float ease = 1f - Mathf.Pow(1f - u, 3f);
                float fYaw = Mathf.LerpAngle(camYaw + 22f, camYaw, ease);
                float fPitch = Mathf.Lerp(29f, camPitch, ease);
                float fDist = Mathf.Lerp(12.2f, camDist, ease);
                Vector3 fPivot = pivot + Vector3.up * Mathf.Lerp(2.8f, 0f, ease);
                Quaternion fRot = Quaternion.Euler(fPitch, fYaw, 0f);
                Vector3 fDir = fRot * Vector3.back;
                if (Physics.SphereCast(fPivot, 0.2f, fDir, out RaycastHit fHit, fDist, mask, QueryTriggerInteraction.Ignore))
                    fDist = Mathf.Max(0.8f, fHit.distance - 0.15f);
                cam.transform.SetPositionAndRotation(fPivot + fDir * fDist, fRot);
                SetBodyVisible(fDist > 0.9f);
                if (u >= 1f) flyInActive = false;
                return;
            }

            cam.transform.SetPositionAndRotation(pivot + dir * camDist, rot);
            SetBodyVisible(camDist > 0.9f);
        }
    }
}

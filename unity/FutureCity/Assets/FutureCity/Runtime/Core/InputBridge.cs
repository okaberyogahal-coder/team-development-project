using UnityEngine;
#if FUTURECITY_INPUTSYSTEM && ENABLE_INPUT_SYSTEM
using UnityEngine.InputSystem;
#endif

namespace FutureCity
{
    public enum FKey { W, A, S, D, Q, E, Shift, Space, H, T, One, Two, Three, Four, Five, Six, N, P, Enter, Up, Down, Left, Right, R, V, LeftBracket, RightBracket, Escape, F }

    /// <summary>新 Input System / 旧 Input Manager のどちらの設定でも動く入力ラッパー。</summary>
    public static class InputBridge
    {
#if FUTURECITY_INPUTSYSTEM && ENABLE_INPUT_SYSTEM
        static Key Map(FKey k)
        {
            switch (k)
            {
                case FKey.W: return Key.W;
                case FKey.A: return Key.A;
                case FKey.S: return Key.S;
                case FKey.D: return Key.D;
                case FKey.Q: return Key.Q;
                case FKey.E: return Key.E;
                case FKey.Shift: return Key.LeftShift;
                case FKey.Space: return Key.Space;
                case FKey.H: return Key.H;
                case FKey.T: return Key.T;
                case FKey.One: return Key.Digit1;
                case FKey.Two: return Key.Digit2;
                case FKey.Three: return Key.Digit3;
                case FKey.Four: return Key.Digit4;
                case FKey.Five: return Key.Digit5;
                case FKey.Six: return Key.Digit6;
                case FKey.N: return Key.N;
                case FKey.P: return Key.P;
                case FKey.Enter: return Key.Enter;
                case FKey.Up: return Key.UpArrow;
                case FKey.Down: return Key.DownArrow;
                case FKey.Left: return Key.LeftArrow;
                case FKey.Right: return Key.RightArrow;
                case FKey.R: return Key.R;
                case FKey.V: return Key.V;
                case FKey.LeftBracket: return Key.LeftBracket;
                case FKey.RightBracket: return Key.RightBracket;
                case FKey.F: return Key.F;
                default: return Key.Escape;
            }
        }

        static Key MapAlt(FKey k)
        {
            switch (k)
            {
                case FKey.Shift: return Key.RightShift;
                case FKey.Enter: return Key.NumpadEnter;
                case FKey.One: return Key.Numpad1;
                case FKey.Two: return Key.Numpad2;
                case FKey.Three: return Key.Numpad3;
                case FKey.Four: return Key.Numpad4;
                case FKey.Five: return Key.Numpad5;
                case FKey.Six: return Key.Numpad6;
                default: return Key.None;
            }
        }

        public static bool Held(FKey k)
        {
            var kb = Keyboard.current;
            if (kb == null) return false;
            if (kb[Map(k)].isPressed) return true;
            var alt = MapAlt(k);
            return alt != Key.None && kb[alt].isPressed;
        }

        public static bool Down(FKey k)
        {
            var kb = Keyboard.current;
            if (kb == null) return false;
            if (kb[Map(k)].wasPressedThisFrame) return true;
            var alt = MapAlt(k);
            return alt != Key.None && kb[alt].wasPressedThisFrame;
        }

        const float TouchLookScale = 0.18f;
        const float TouchPinchScale = 0.015f;
        const float SyntheticMouseSuppressSeconds = 0.4f;
        const float MaxSingleFrameTouchJumpSqr = 40000f; // 200px

        static int touchFrame = -1;
        static bool touchActive;
        static int activeTouchId = -1;
        static bool touchDown;
        static bool touchUp;
        static bool touchPinching;
        static bool suppressTapUntilAllReleased;
        static bool hasPrevSinglePos;
        static Vector2 prevSinglePos;
        static Vector2 touchPos;
        static Vector2 touchDelta;
        static bool hasPrevPinchDist;
        static float prevPinchDist;
        static float pinchScroll;
        static float lastTouchActivityTime = -10f;
        static bool lastPointerWasTouch;

        static bool TouchRecentlyActive =>
            touchActive || touchDown || touchUp || touchPinching ||
            (Time.unscaledTime - lastTouchActivityTime < SyntheticMouseSuppressSeconds);

        static void SyncTouchFrame()
        {
            if (touchFrame == Time.frameCount) return;
            touchFrame = Time.frameCount;
            touchDown = false;
            touchUp = false;
            touchDelta = Vector2.zero;
            pinchScroll = 0f;

            var ts = Touchscreen.current;
            if (ts == null)
            {
                touchActive = false;
                activeTouchId = -1;
                touchPinching = false;
                suppressTapUntilAllReleased = false;
                hasPrevSinglePos = false;
                hasPrevPinchDist = false;
                if (Mouse.current != null && (Mouse.current.leftButton.wasPressedThisFrame || Mouse.current.rightButton.wasPressedThisFrame))
                    lastPointerWasTouch = false;
                return;
            }

            int pressedCount = 0;
            Vector2 pos0 = Vector2.zero, pos1 = Vector2.zero;
            int id0 = -1;
            bool pressedThisFrame0 = false;
            bool anyReleased = false;
            bool releasedWasCanceled = false;
            bool releasedMatchingActive = false;
            bool anySameFrameTap = false;
            Vector2 releasedPos = touchPos;

            var touches = ts.touches;
            int count = touches.Count;
            for (int i = 0; i < count; i++)
            {
                var t = touches[i];
                var phase = t.phase.ReadValue();
                bool isPressed = t.press.isPressed && phase != UnityEngine.InputSystem.TouchPhase.Ended && phase != UnityEngine.InputSystem.TouchPhase.Canceled;
                if (isPressed)
                {
                    Vector2 p = t.position.ReadValue();
                    if (pressedCount == 0)
                    {
                        pos0 = p;
                        id0 = t.touchId.ReadValue();
                        pressedThisFrame0 = t.press.wasPressedThisFrame;
                    }
                    else if (pressedCount == 1)
                    {
                        pos1 = p;
                    }
                    pressedCount++;
                }
                else if (t.press.wasReleasedThisFrame || phase == UnityEngine.InputSystem.TouchPhase.Ended || phase == UnityEngine.InputSystem.TouchPhase.Canceled)
                {
                    bool canceled = phase == UnityEngine.InputSystem.TouchPhase.Canceled;
                    int tid = t.touchId.ReadValue();
                    if (t.press.wasPressedThisFrame && !canceled)
                    {
                        anySameFrameTap = true;
                        releasedPos = t.position.ReadValue();
                    }
                    if (!anyReleased || (activeTouchId >= 0 && tid == activeTouchId))
                    {
                        anyReleased = true;
                        releasedWasCanceled = canceled;
                        releasedPos = t.position.ReadValue();
                        if (activeTouchId >= 0 && tid == activeTouchId) releasedMatchingActive = true;
                    }
                }
            }

            // Fallback for virtual/simulated touch devices that only populate primaryTouch.
            if (pressedCount == 0 && !anyReleased && !anySameFrameTap)
            {
                var primary = ts.primaryTouch;
                var phase = primary.phase.ReadValue();
                if (primary.press.isPressed && phase != UnityEngine.InputSystem.TouchPhase.Ended && phase != UnityEngine.InputSystem.TouchPhase.Canceled)
                {
                    pressedCount = 1;
                    pos0 = primary.position.ReadValue();
                    id0 = primary.touchId.ReadValue();
                    pressedThisFrame0 = primary.press.wasPressedThisFrame;
                }
                else if (primary.press.wasReleasedThisFrame || phase == UnityEngine.InputSystem.TouchPhase.Ended || phase == UnityEngine.InputSystem.TouchPhase.Canceled)
                {
                    bool canceled = phase == UnityEngine.InputSystem.TouchPhase.Canceled;
                    anyReleased = true;
                    releasedWasCanceled = canceled;
                    releasedPos = primary.position.ReadValue();
                    if (primary.press.wasPressedThisFrame && !canceled) anySameFrameTap = true;
                }
            }

            if (pressedCount >= 2)
            {
                lastTouchActivityTime = Time.unscaledTime;
                lastPointerWasTouch = true;
                touchPinching = true;
                suppressTapUntilAllReleased = true;
                touchActive = false;
                activeTouchId = -1;
                hasPrevSinglePos = false;

                float dist = Vector2.Distance(pos0, pos1);
                if (hasPrevPinchDist)
                {
                    float deltaPx = dist - prevPinchDist;
                    pinchScroll = Mathf.Clamp(deltaPx * TouchPinchScale, -1.5f, 1.5f);
                }
                prevPinchDist = dist;
                hasPrevPinchDist = true;
                return;
            }

            hasPrevPinchDist = false;

            if (pressedCount == 1)
            {
                lastTouchActivityTime = Time.unscaledTime;
                lastPointerWasTouch = true;
                if (touchPinching || suppressTapUntilAllReleased)
                {
                    touchPinching = false;
                    touchActive = false;
                    activeTouchId = -1;
                    hasPrevSinglePos = false;
                    return;
                }

                bool starting = !touchActive || pressedThisFrame0 || (id0 >= 0 && activeTouchId >= 0 && id0 != activeTouchId);
                touchPos = pos0;
                touchActive = true;
                activeTouchId = id0;
                if (starting)
                {
                    touchDown = true;
                    prevSinglePos = pos0;
                    hasPrevSinglePos = true;
                    touchDelta = Vector2.zero;
                }
                else
                {
                    Vector2 raw = hasPrevSinglePos ? (pos0 - prevSinglePos) : Vector2.zero;
                    prevSinglePos = pos0;
                    hasPrevSinglePos = true;
                    if (raw.sqrMagnitude <= MaxSingleFrameTouchJumpSqr)
                        touchDelta = raw * TouchLookScale;
                }
                return;
            }

            // pressedCount == 0: all fingers released.
            bool wasActive = touchActive;
            bool suppressed = suppressTapUntilAllReleased;
            touchActive = false;
            activeTouchId = -1;
            touchPinching = false;
            hasPrevSinglePos = false;
            suppressTapUntilAllReleased = false;

            if (!suppressed)
            {
                if (wasActive && !releasedWasCanceled)
                {
                    if (anyReleased || releasedMatchingActive) touchPos = releasedPos;
                    touchUp = true;
                    lastTouchActivityTime = Time.unscaledTime;
                    lastPointerWasTouch = true;
                }
                else if (anySameFrameTap)
                {
                    touchPos = releasedPos;
                    touchDown = true;
                    touchUp = true;
                    lastTouchActivityTime = Time.unscaledTime;
                    lastPointerWasTouch = true;
                }
                else if (anyReleased)
                {
                    lastTouchActivityTime = Time.unscaledTime;
                    lastPointerWasTouch = true;
                }
            }
            else if (anyReleased)
            {
                lastTouchActivityTime = Time.unscaledTime;
                lastPointerWasTouch = true;
            }

            if (!TouchRecentlyActive && Mouse.current != null &&
                (Mouse.current.leftButton.wasPressedThisFrame || Mouse.current.rightButton.wasPressedThisFrame))
            {
                lastPointerWasTouch = false;
            }
        }

        public static bool LastPointerWasTouch { get { SyncTouchFrame(); return lastPointerWasTouch; } }

        public static Vector2 MouseDelta
        {
            get
            {
                SyncTouchFrame();
                if (touchActive) return touchDelta;
                if (TouchRecentlyActive) return Vector2.zero;
                return Mouse.current != null ? Mouse.current.delta.ReadValue() * 0.1f : Vector2.zero;
            }
        }

        public static bool RightMouse
        {
            get
            {
                SyncTouchFrame();
                if (TouchRecentlyActive) return false;
                return Mouse.current != null && Mouse.current.rightButton.isPressed;
            }
        }

        public static bool LeftMouseDown
        {
            get
            {
                SyncTouchFrame();
                if (touchDown) return true;
                if (TouchRecentlyActive) return false;
                if (Mouse.current != null && Mouse.current.leftButton.wasPressedThisFrame)
                {
                    lastPointerWasTouch = false;
                    return true;
                }
                return false;
            }
        }

        public static bool LeftMouse
        {
            get
            {
                SyncTouchFrame();
                if (touchActive) return true;
                if (TouchRecentlyActive) return false;
                return Mouse.current != null && Mouse.current.leftButton.isPressed;
            }
        }

        public static bool LeftMouseUp
        {
            get
            {
                SyncTouchFrame();
                if (touchUp) return true;
                if (TouchRecentlyActive) return false;
                return Mouse.current != null && Mouse.current.leftButton.wasReleasedThisFrame;
            }
        }

        public static bool RightMouseDown
        {
            get
            {
                SyncTouchFrame();
                if (TouchRecentlyActive) return false;
                if (Mouse.current != null && Mouse.current.rightButton.wasPressedThisFrame)
                {
                    lastPointerWasTouch = false;
                    return true;
                }
                return false;
            }
        }

        /// <summary>マウスまたはタッチ位置（画面ピクセル、左下が原点）</summary>
        public static Vector2 MousePosition
        {
            get
            {
                SyncTouchFrame();
                if (TouchRecentlyActive) return touchPos;
                return Mouse.current != null ? Mouse.current.position.ReadValue() : Vector2.zero;
            }
        }

        public static float Scroll
        {
            get
            {
                SyncTouchFrame();
                if (Mathf.Abs(pinchScroll) > 0.0001f) return pinchScroll;
                if (Mouse.current == null) return 0f;
                float y = Mouse.current.scroll.ReadValue().y;
                if (Mathf.Abs(y) <= 0.01f) return 0f;
                return Mathf.Clamp(y / 120f, -1f, 1f);
            }
        }
#else
        static KeyCode Map(FKey k)
        {
            switch (k)
            {
                case FKey.W: return KeyCode.W;
                case FKey.A: return KeyCode.A;
                case FKey.S: return KeyCode.S;
                case FKey.D: return KeyCode.D;
                case FKey.Q: return KeyCode.Q;
                case FKey.E: return KeyCode.E;
                case FKey.Shift: return KeyCode.LeftShift;
                case FKey.Space: return KeyCode.Space;
                case FKey.H: return KeyCode.H;
                case FKey.T: return KeyCode.T;
                case FKey.One: return KeyCode.Alpha1;
                case FKey.Two: return KeyCode.Alpha2;
                case FKey.Three: return KeyCode.Alpha3;
                case FKey.Four: return KeyCode.Alpha4;
                case FKey.Five: return KeyCode.Alpha5;
                case FKey.Six: return KeyCode.Alpha6;
                case FKey.N: return KeyCode.N;
                case FKey.P: return KeyCode.P;
                case FKey.Enter: return KeyCode.Return;
                case FKey.Up: return KeyCode.UpArrow;
                case FKey.Down: return KeyCode.DownArrow;
                case FKey.Left: return KeyCode.LeftArrow;
                case FKey.Right: return KeyCode.RightArrow;
                case FKey.R: return KeyCode.R;
                case FKey.V: return KeyCode.V;
                case FKey.LeftBracket: return KeyCode.LeftBracket;
                case FKey.RightBracket: return KeyCode.RightBracket;
                case FKey.F: return KeyCode.F;
                default: return KeyCode.Escape;
            }
        }

        static KeyCode MapAlt(FKey k)
        {
            switch (k)
            {
                case FKey.Shift: return KeyCode.RightShift;
                case FKey.Enter: return KeyCode.KeypadEnter;
                case FKey.One: return KeyCode.Keypad1;
                case FKey.Two: return KeyCode.Keypad2;
                case FKey.Three: return KeyCode.Keypad3;
                case FKey.Four: return KeyCode.Keypad4;
                case FKey.Five: return KeyCode.Keypad5;
                case FKey.Six: return KeyCode.Keypad6;
                default: return KeyCode.None;
            }
        }

        public static bool Held(FKey k)
        {
            if (Input.GetKey(Map(k))) return true;
            var alt = MapAlt(k);
            return alt != KeyCode.None && Input.GetKey(alt);
        }

        public static bool Down(FKey k)
        {
            if (Input.GetKeyDown(Map(k))) return true;
            var alt = MapAlt(k);
            return alt != KeyCode.None && Input.GetKeyDown(alt);
        }

        public static bool LastPointerWasTouch => Input.touchCount > 0;
        public static Vector2 MouseDelta => new Vector2(Input.GetAxis("Mouse X"), Input.GetAxis("Mouse Y"));
        public static bool RightMouse => Input.GetMouseButton(1);
        public static bool LeftMouseDown => Input.GetMouseButtonDown(0);
        public static bool LeftMouse => Input.GetMouseButton(0);
        public static bool LeftMouseUp => Input.GetMouseButtonUp(0);
        public static bool RightMouseDown => Input.GetMouseButtonDown(1);
        public static Vector2 MousePosition => Input.mousePosition;

        public static float Scroll
        {
            get
            {
                float y = Input.mouseScrollDelta.y;
                if (Mathf.Abs(y) <= 0.01f) return 0f;
                return Mathf.Clamp(y, -1f, 1f);
            }
        }
#endif
    }
}

using UnityEngine;

namespace FutureCity
{
    /// <summary>
    /// ベンチなどに座れる場所。位置と向きだけを持ち、座る処理本体は PlayerWalker / MiraiWorld が担う。
    /// モーションは後から差し替えられるよう、ここでは姿勢の状態遷移に必要な情報だけを保持する。
    /// </summary>
    public class BenchSeat : MonoBehaviour
    {
        [Tooltip("座るキャラクターの足元基準位置（床面のワールド座標）")]
        public Vector3 seatPoint;
        public float? SurfaceY { get; private set; }

        [Tooltip("座ったときに向く方向（Y軸回転・度）")]
        public float yaw;

        [Tooltip("現在この席に座っているか（プレイヤー用の簡易管理）")]
        public bool occupied;

        bool occupiedByNpc;
        bool occupiedByPlayer;

        /// <summary>ワールド座標と向きから席を初期化する。</summary>
        public void Init(Vector3 point, float facingYaw, float? surfaceY = null)
        {
            seatPoint = point;
            SurfaceY = surfaceY;
            yaw = facingYaw;
            transform.position = point;
            transform.rotation = Quaternion.Euler(0f, facingYaw, 0f);
            occupiedByNpc = false;
            occupiedByPlayer = false;
            occupied = false;
        }

        public static void AlignVisual(Transform visual, Animator animator, float surfaceY)
        {
            if (animator == null || !animator.isHuman) return;
            var leftHip = animator.GetBoneTransform(HumanBodyBones.LeftUpperLeg);
            var rightHip = animator.GetBoneTransform(HumanBodyBones.RightUpperLeg);
            if (leftHip == null || rightHip == null) return;

            // The thigh-joint centers sit above the contact patch on the clothing.
            float jointHeight = (leftHip.position.y + rightHip.position.y) * 0.5f;
            float clearance = 0.08f * animator.humanScale * Mathf.Abs(animator.transform.lossyScale.y);
            visual.position += Vector3.up * (surfaceY + clearance - jointHeight);
        }

        public bool TryReserveByPlayer()
        {
            if (occupied) return false;
            occupiedByPlayer = true;
            occupied = true;
            return true;
        }

        public void ReleasePlayerReservation()
        {
            occupiedByPlayer = false;
            occupied = occupiedByNpc;
        }

        public void SetNpcOccupied(bool value)
        {
            occupiedByNpc = value;
            occupied = occupiedByNpc || occupiedByPlayer;
        }

        void OnDrawGizmosSelected()
        {
            Gizmos.color = new Color(0.2f, 0.8f, 1f, 0.9f);
            var p = Application.isPlaying ? seatPoint : transform.position;
            Gizmos.DrawWireSphere(p, 0.18f);
            var rot = Quaternion.Euler(0f, Application.isPlaying ? yaw : transform.eulerAngles.y, 0f);
            Gizmos.DrawRay(p, rot * Vector3.forward * 0.5f);
        }
    }
}

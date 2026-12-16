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

        internal static Collider MeasureSeat(Vector3 floor, Vector3 forward, float nominalY,
            out float surfaceY, out float frontEdge)
        {
            const float probeHeight = 0.14f;
            surfaceY = nominalY;
            frontEdge = 0f;
            Vector3 origin = new Vector3(floor.x, nominalY + probeHeight, floor.z);
            if (!Physics.Raycast(origin, Vector3.down, out var top, probeHeight * 2f,
                ~(1 << PlayerWalker.PeopleLayer), QueryTriggerInteraction.Ignore) || top.normal.y < 0.6f)
                return null;

            surfaceY = top.point.y;
            origin.y = surfaceY + probeHeight;
            const float step = 0.025f;
            // Follow the same cushion to its front edge, including the rounded lip.
            for (float z = step; z <= 0.65f; z += step)
            {
                if (!top.collider.Raycast(new Ray(origin + forward * z, Vector3.down), out var edge, probeHeight + 0.065f) ||
                    edge.normal.y < 0.35f)
                    break;
                frontEdge = z;
            }
            // A rounded cushion can extend farther at shin height than its flat top.
            Vector3 lipStart = origin + forward * (frontEdge + .10f) - Vector3.up * (probeHeight + .04f);
            if (top.collider.Raycast(new Ray(lipStart, -forward), out var lip, .10f) &&
                Vector3.Dot(lip.normal, forward) > .35f)
                frontEdge += .10f - lip.distance;
            return top.collider;
        }

        internal static float BackrestClearance(Collider seat, Vector3 floor, Vector3 forward, Vector3 backPoint)
        {
            if (seat == null) return 0f;
            Vector3 origin = backPoint + forward * (0.12f - Vector3.Dot(backPoint - floor, forward));
            if (!seat.Raycast(new Ray(origin, -forward), out var back, 0.70f) || Vector3.Dot(back.normal, forward) < 0.25f)
                return 0f;
            return Mathf.Max(0f, Vector3.Dot(back.point - backPoint, forward) + 0.012f);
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

using UnityEngine;
using UnityEngine.Playables;

namespace MiraifuAvatarPrototype
{
    // Animation-time IK on the instantiated avatar. The authored rig and clips remain shared.
    public sealed class MiraifuSeatFootPlacement : MonoBehaviour
    {
        Animator animator;
        float weight;
        Vector3 leftPosition, rightPosition;

        void Awake() => animator = GetComponent<Animator>();

        public void Solve(Vector3 left, Vector3 right, float blend, PlayableGraph graph)
        {
            leftPosition = left;
            rightPosition = right;
            weight = Mathf.SmoothStep(0f, 1f, blend);
            try { graph.Evaluate(0f); }
            finally { weight = 0f; }
        }

        void OnAnimatorIK(int layerIndex)
        {
            SetFoot(AvatarIKGoal.LeftFoot, leftPosition);
            SetFoot(AvatarIKGoal.RightFoot, rightPosition);
        }

        void SetFoot(AvatarIKGoal foot, Vector3 position)
        {
            animator.SetIKPositionWeight(foot, weight);
            if (weight <= 0f) return;
            animator.SetIKPosition(foot, position);
        }
    }
}

using Melife.AvatarV3;
using MiraifuAvatarPrototype;
using NUnit.Framework;
using UnityEngine;

namespace FutureCity.Tests
{
    public class HighFiveTests
    {
        [Test]
        public void EveryPairMeetsPalmToPalmAndRestoresItsIdlePose()
        {
            var models = Resources.Load<V3AvatarLibrary>(V3AvatarLibrary.ResourcePath).models;
            Assert.That(models.Length, Is.EqualTo(6));
            foreach (var first in models)
            foreach (var second in models)
            {
                var a = Object.Instantiate(first.prefab);
                var b = Object.Instantiate(second.prefab);
                try
                {
                    var actor = a.GetComponent<MiraifuRuntimeAvatar>();
                    var other = b.GetComponent<MiraifuRuntimeAvatar>();
                    actor.Initialize(first.defaults);
                    other.Initialize(second.defaults);
                    a.GetComponentInChildren<Animator>().cullingMode = AnimatorCullingMode.AlwaysAnimate;
                    b.GetComponentInChildren<Animator>().cullingMode = AnimatorCullingMode.AlwaysAnimate;
                    actor.SampleMotion(.15f);
                    other.SampleMotion(.55f);
                    b.transform.position += new Vector3(1.25f, .1f, .45f);
                    var before = b.transform.position;
                    var left = new HighFivePose(a.transform);
                    var right = new HighFivePose(b.transform);
                    CheckContact(left, right, first.modelId + " / " + second.modelId);
                    Assert.That(b.transform.position, Is.EqualTo(before));
                }
                finally
                {
                    Object.DestroyImmediate(a);
                    Object.DestroyImmediate(b);
                }
            }
        }

        [Test]
        public void LegacyCostumesAlsoHaveTheRequiredRig()
        {
            var prefabs = Resources.LoadAll<GameObject>("FutureCityAvatars/Characters");
            Assert.IsNotEmpty(prefabs);
            foreach (var prefab in prefabs)
            {
                var root = Object.Instantiate(prefab);
                try { Assert.IsTrue(new HighFivePose(root.transform).Ready, prefab.name); }
                finally { Object.DestroyImmediate(root); }
            }
        }

        static void CheckContact(HighFivePose a, HighFivePose b, string label)
        {
            Assert.IsTrue(a.Ready && b.Ready, label);
            var idle = a.Palm;
            HighFivePose.Sample(a, b, HighFivePose.Impact);
            Assert.That(Vector3.Distance(a.Palm, b.Palm), Is.InRange(.035f, .065f), label);
            Assert.That(Vector3.Dot(a.Normal, b.Normal), Is.LessThan(-.98f), label);
            a.Restore();
            b.Restore();
            Assert.That(Vector3.Distance(a.Palm, idle), Is.LessThan(.001f), label);
        }
    }
}

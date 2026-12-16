using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Scripting;

namespace FutureCity
{
    public partial class MiraiWorld
    {
        [Serializable]
        sealed class HostHudGuideDto
        {
            public bool active;
            public string label, arrow;
            public int distance;
        }

        [Serializable]
        sealed class HostHudPromptDto
        {
            public string kind, title, sub, button, accent;
            public bool dismissible;
        }

        [Serializable]
        sealed class HostHudProfileDto
        {
            public bool authenticated;
            public string name;
            public string[] teaches, learns;
        }

        [Serializable]
        sealed class HostHudPersonDto
        {
            public string name, ageBadge, bio;
            public string[] teaches, learns, quals;
        }

        [Serializable]
        sealed class HostHudConnectSuggestionDto
        {
            public int index;
            public string name, ageBadge, reason;
        }

        [Serializable]
        sealed class HostHudTopicDto
        {
            public string id, title, prompt;
            public string[] hints;
        }

        [Serializable]
        sealed class HostHudRoomTopicsDto
        {
            public string roomId, roomName, accent;
            public int index;
            public HostHudTopicDto[] topics;
        }

        [Serializable]
        sealed class HostHudStateDto
        {
            public string panel, nickname, roomId, roomName, toastText;
            public bool authenticated, hasPerson, hasRoomTopics;
            public int roomCount, participantCount, toastSeq;
            public PlazaRoomCounts roomCounts;
            public HostHudGuideDto guide;
            public HostHudPromptDto prompt;
            public HostHudProfileDto profile;
            public HostHudPersonDto person;
            public HostHudConnectSuggestionDto[] connectSuggestions;
            public HostHudRoomTopicsDto roomTopics;
            public float lookSensitivity, userScale;
        }

        [Serializable]
        sealed class HostHudActionDto
        {
            public string action, roomId;
            public int index;
            public bool manage;
            public float value;
        }

        bool hostHudEnabled;
        int toastSeq;
        string lastPublishedHudJson;

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void MelifeHudState(string json);
#endif

        [Preserve]
        public void SetHostHudEnabled(string enabled)
        {
            hostHudEnabled = enabled == "1";
            if (hostHudEnabled)
            {
                uiRects.Clear();
                uiRectsLast.Clear();
                lastPublishedHudJson = null;
                PublishHostHud(true);
            }
        }

        [Preserve]
        public void HandleHostHudAction(string json)
        {
            if (string.IsNullOrEmpty(json) || player == null || campus == null) return;
            HostHudActionDto cmd;
            try { cmd = JsonUtility.FromJson<HostHudActionDto>(json); }
            catch (ArgumentException) { return; }
            if (cmd == null || string.IsNullOrEmpty(cmd.action)) return;

            switch (cmd.action)
            {
                case "startPlaza":
                    if (panel == Panel.Intro) StartPlaza();
                    break;
                case "openMenu":
                    if (cmd.index >= 0 && cmd.index <= 5) OpenMenu(cmd.index);
                    break;
                case "back":
                    Back();
                    break;
                case "activatePrompt":
                    if (panel == Panel.None) ActivatePrompt();
                    break;
                case "dismissPrompt":
                    if (CanDismissProfilePrompt) dismissedProfilePrompts.Add(focus);
                    break;
                case "stopGuide":
                    StopGuide();
                    player.StopAuto();
                    break;
                case "guideRoom":
                {
                    var room = FindRoomById(cmd.roomId);
                    if (room != null)
                    {
                        SetPanel(Panel.None);
                        Guide(room.door, room.name);
                    }
                    break;
                }
                case "enterRoom":
                {
                    var room = FindRoomById(cmd.roomId);
                    if (room != null)
                    {
                        SetPanel(Panel.None);
                        RequestEnterRoom(room, true);
                    }
                    break;
                }
                case "leaveRoom":
                    if (currentRoom != null) LeaveRoom(true);
                    break;
                case "openRoomTopics":
                    if (currentRoom != null) SetPanel(Panel.RoomTopics);
                    break;
                case "nextTopic":
                    if (currentRoom != null) Topics.Next(currentRoom.id);
                    break;
                case "selectTopic":
                    if (currentRoom != null) Topics.Select(currentRoom.id, cmd.index);
                    break;
                case "openPerson":
                    if (people != null && cmd.index >= 0 && cmd.index < people.Count)
                    {
                        personView = people[cmd.index];
                        SetPanel(Panel.Person);
                    }
                    break;
                case "openAccount":
                    WebSessionBridge.OpenAccount(webSession != null && webSession.authenticated);
                    break;
                case "openMaterials":
                    WebSessionBridge.OpenMaterials(cmd.manage);
                    break;
                case "setLookSensitivity":
                    player.lookSensitivity = Mathf.Clamp(Mathf.Round(cmd.value * 10f) / 10f, 0.3f, 4f);
                    break;
                case "setUserScale":
                    userScale = Mathf.Clamp(cmd.value, 1f, 1.35f);
                    break;
                case "resetView":
                    player.ResetView();
                    SetPanel(Panel.None);
                    break;
                case "resetSpawn":
                    if (currentRoom != null) LeaveRoom(false);
                    if (player.IsSitting) StandUpFromSeat();
                    player.Teleport(campus.Spawn, campus.SpawnYaw);
                    SetPanel(Panel.None);
                    break;
            }
            PublishHostHud(true);
        }

        void PublishHostHud(bool force = false)
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            if (!hostHudEnabled || player == null || campus == null || creatingWebAvatar || previewingWebAvatar) return;

            bool authed = webSession != null && webSession.authenticated;
            var counts = new PlazaRoomCounts();
            for (int i = 0; i < campus.Rooms.Count; i++)
            {
                var r = campus.Rooms[i];
                int rc = RoomCount(r);
                if (r.id == "learn") counts.learn = rc;
                else if (r.id == "story") counts.story = rc;
                else if (r.id == "cafe") counts.cafe = rc;
                else if (r.id == "hobby") counts.hobby = rc;
            }

            var guideDto = new HostHudGuideDto { active = false, label = "", arrow = "", distance = 0 };
            if (guideTarget.HasValue && cam != null)
            {
                Vector3 d = guideTarget.Value - player.transform.position;
                d.y = 0f;
                float rel = Mathf.DeltaAngle(cam.transform.eulerAngles.y, Mathf.Atan2(d.x, d.z) * Mathf.Rad2Deg);
                int idx = ((Mathf.RoundToInt(rel / 45f) % 8) + 8) % 8;
                guideDto.active = true;
                guideDto.label = guideLabel ?? "";
                guideDto.arrow = Arrows[idx];
                guideDto.distance = Mathf.RoundToInt(d.magnitude);
            }

            var promptDto = new HostHudPromptDto { kind = "", title = "", sub = "", button = "", accent = "#2563eb", dismissible = false };
            if (panel == Panel.None)
            {
                if (player.IsSitting)
                {
                    promptDto.kind = "sit";
                    promptDto.title = "座っています";
                    promptDto.sub = "その場で休めます。W A S D や Space でも立ち上がれます。";
                    promptDto.button = $"立ち上がる（{ActKey}）";
                    promptDto.accent = Hex(BrandBlue);
                }
                else if (CanDismissProfilePrompt && focus != null)
                {
                    promptDto.kind = "person";
                    promptDto.title = $"{focus.profile.name}さん（{AgeBadgeLabel(focus.profile.age)}）";
                    promptDto.sub = "プロフィールを見ることができます（デモ人物）";
                    promptDto.button = $"プロフィールを見る（{ActKey}）";
                    promptDto.accent = Hex(BrandBlue);
                    promptDto.dismissible = true;
                }
                else if (pendingRoom != null)
                {
                    promptDto.kind = "room";
                    promptDto.title = pendingRoom.name;
                    promptDto.sub = $"{pendingRoom.caption}。いま {RoomCount(pendingRoom)}/8人。";
                    promptDto.button = $"入室する（{ActKey}）";
                    promptDto.accent = Hex(Darken(pendingRoom.color, 0.78f));
                }
                else if (nearGate != null)
                {
                    promptDto.kind = "gate";
                    promptDto.title = MiraiData.FeatureName(nearGate.feature);
                    promptDto.sub = MiraiData.FeatureCaption(nearGate.feature);
                    promptDto.button = $"ひらく（{ActKey}）";
                    promptDto.accent = Hex(MiraiData.FeatureColor(nearGate.feature));
                }
                else if (nearSeat != null)
                {
                    promptDto.kind = "seat";
                    promptDto.title = "椅子・ベンチ";
                    promptDto.sub = "近くの椅子やベンチに座ることができます。";
                    promptDto.button = $"座る（{ActKey}）";
                    promptDto.accent = Hex(BrandBlue);
                }
            }

            string activeToast = !string.IsNullOrEmpty(toast) && Time.time <= toastUntil ? toast : "";

            HostHudPersonDto personDto = null;
            if (panel == Panel.Person && personView != null)
            {
                var qList = new string[personView.quals.Count];
                for (int i = 0; i < personView.quals.Count; i++) qList[i] = personView.quals[i].name;
                personDto = new HostHudPersonDto
                {
                    name = personView.name,
                    ageBadge = AgeBadgeLabel(personView.age),
                    bio = personView.bio ?? "",
                    teaches = personView.teaches.ToArray(),
                    learns = personView.learns.ToArray(),
                    quals = qList,
                };
            }

            HostHudConnectSuggestionDto[] suggestions = Array.Empty<HostHudConnectSuggestionDto>();
            if (panel == Panel.Connect && people != null && me != null)
            {
                var list = new List<HostHudConnectSuggestionDto>();
                for (int i = 0; i < people.Count; i++)
                {
                    var p = people[i];
                    string why = null;
                    foreach (var t in p.teaches) if (me.learns.Contains(t)) { why = $"「{t}」を教えられます"; break; }
                    if (why == null) foreach (var l in p.learns) if (me.teaches.Contains(l)) { why = $"「{l}」を学びたい"; break; }
                    if (why == null) continue;
                    list.Add(new HostHudConnectSuggestionDto
                    {
                        index = i,
                        name = p.name,
                        ageBadge = AgeBadgeLabel(p.age),
                        reason = why,
                    });
                    if (list.Count >= 6) break;
                }
                suggestions = list.ToArray();
            }

            HostHudRoomTopicsDto roomTopicsDto = null;
            if (panel == Panel.RoomTopics && currentRoom != null)
            {
                var roomTopicsArr = Topics.ForRoom(currentRoom.id);
                var items = new HostHudTopicDto[roomTopicsArr.Length];
                for (int i = 0; i < roomTopicsArr.Length; i++)
                {
                    items[i] = new HostHudTopicDto
                    {
                        id = roomTopicsArr[i].id,
                        title = roomTopicsArr[i].title,
                        prompt = roomTopicsArr[i].prompt,
                        hints = roomTopicsArr[i].hints ?? Array.Empty<string>(),
                    };
                }
                roomTopicsDto = new HostHudRoomTopicsDto
                {
                    roomId = currentRoom.id,
                    roomName = currentRoom.name,
                    accent = Hex(Darken(currentRoom.color, 0.78f)),
                    index = Topics.Index(currentRoom.id),
                    topics = items,
                };
            }

            var dto = new HostHudStateDto
            {
                panel = panel.ToString(),
                authenticated = authed,
                nickname = me != null ? me.name ?? "" : "",
                roomId = currentRoom != null ? currentRoom.id : "",
                roomName = currentRoom != null ? currentRoom.name : "",
                roomCount = currentRoom != null ? RoomCount(currentRoom) : 0,
                participantCount = 1 + plazaAvatars.Count,
                roomCounts = counts,
                guide = guideDto,
                prompt = promptDto,
                toastText = activeToast,
                toastSeq = toastSeq,
                profile = new HostHudProfileDto
                {
                    authenticated = authed,
                    name = me != null ? me.name ?? "" : "",
                    teaches = me != null ? me.teaches.ToArray() : Array.Empty<string>(),
                    learns = me != null ? me.learns.ToArray() : Array.Empty<string>(),
                },
                person = personDto,
                hasPerson = personDto != null,
                connectSuggestions = suggestions,
                roomTopics = roomTopicsDto,
                hasRoomTopics = roomTopicsDto != null,
                lookSensitivity = Mathf.Round(player.lookSensitivity * 10f) / 10f,
                userScale = userScale,
            };

            string payload = JsonUtility.ToJson(dto);
            if (!force && payload == lastPublishedHudJson) return;
            lastPublishedHudJson = payload;
            MelifeHudState(payload);
#endif
        }
    }
}

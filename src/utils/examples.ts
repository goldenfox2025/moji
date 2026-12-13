import { newFile, newChapter, uid, toDoc } from "./manuscript";
import type { Kind } from "../types";

export function example(kind: Kind) {
  const essay = kind === "essay";
  const file = newFile(essay ? "窗台上的春天" : "雾渡来信", kind, "墨迹范本", essay ? 1 : 0);
  if (essay) {
    file.chapters[0].content = toDoc(
      "上个月搬家，我最后才把那盆薄荷从旧窗台上拿下来。花盆底下，积灰的瓷砖上留了一个圆圆的白印。\n新家的窗台朝东。早上六点半，太阳从对面那栋楼的缝隙里挤进来，先照见薄荷叶背细小的绒毛，然后照见我没来得及收的杯子。\n我总以为春天要等到走出门才能遇见。其实只要把窗子推开一点，风就替我把它捎来了。",
    );
    return file;
  }
  file.project.description = "一班早已停航的渡船，每逢大雾就会送来一封寄往过去的信。";
  file.project.notes = [
    {
      id: uid(),
      category: "人物",
      title: "沈青",
      text: "旧邮局最后一位投递员。左手写字，随身带着一枚铜质邮戳。父亲在十七年前离开渡口。",
    },
    {
      id: uid(),
      category: "地点",
      title: "白露渡",
      text: "城北的旧渡口。退潮后可以从石阶走到江心的小岛。",
    },
  ];
  file.chapters = [
    [
      "第一章　雾起时",
      "九月初三 · 清晨",
      "那年秋天，江上的雾来得比往年早。\n沈青推开邮局的木门，檐下那只铜铃响了两声。街上一个人也没有，连隔壁早点铺的炉火都还没生起来。她把自行车靠在墙边，伸手去摸信箱的锁。\n锁已经开了。\n一封信躺在箱底。信封是旧式的牛皮纸，四角洇着水，邮票上的轮船只剩下半截桅杆。收件人的名字却清清楚楚，是她自己。\n她翻过信封，看见一行熟悉的字。\n「九月初三，雾散之前，到白露渡等我。」\n江面上传来一声低沉的汽笛。那声音在雾里走了很久，撞上沿岸一扇扇紧闭的窗，最后才落到她的耳朵里。\n白露渡已经停航十七年了。",
    ],
    [
      "第二章　逆水的船",
      "九月初三 · 辰时",
      "她赶到渡口的时候，一条木船正逆水而来。\n船头坐着一个小姑娘，双脚悬在江面上，一晃一晃。",
    ],
    ["第三章　旧邮戳", "十七年前 · 冬", "父亲教她盖邮戳，总要先在桌上铺一张旧报纸。"],
    ["第四章　江心岛", "九月初三 · 午后", "退潮后的石阶上，露出半行被水磨平的字。"],
  ].map(([title, timelineLabel, text], i) => ({
    ...newChapter(file.project.id, i, title, text),
    timelineLabel,
    timelineOrder: [1, 2, 0, 3][i],
    tags: i === 0 ? ["伏笔", "渡口"] : [],
    notes: i === 0 ? "开篇的铜铃和汽笛，在末章再出现一次。" : "",
  }));
  return file;
}

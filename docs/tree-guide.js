const forestGuide = 'https://www.rinya.maff.go.jp/hokkaido/komagatake_fc/guide/';

const groups = [
  {
    name: '扇形・手のひら形の葉',
    question: '葉全体の輪郭と、葉脈がどこから広がるかを見ます。',
    entries: [
      ['イチョウ', '扇形の葉。細い葉脈が柄の側から広がり、何度も二股に分かれます。', '千葉県教育委員会', 'https://www.pref.chiba.lg.jp/kyouiku/shidou/gakuryoku/kateigakushuu/documents/007_ikimono.pdf#page=2'],
      ['イロハモミジ', '葉が手のひらのように深く5～7つに分かれます。実があれば、2枚の翼が対になる様子も写しましょう。', '大阪府立環境農林水産総合研究所', 'https://www.knsk-osaka.jp/zukan/zukan_database/tree/e472a69b38c51ed/db6d932cea14f08.html']
    ]
  },
  {
    name: '縁にギザギザのある葉',
    question: '葉の中央から縁までの葉脈、葉の幅が最も広い位置、葉裏の色を見比べます。',
    entries: [
      ['ケヤキ', '葉の付け根は左右で少しずれます。中央から伸びた葉脈が、一つずつギザギザの先に届きます。', '北海道森林管理局', forestGuide + '28_keyaki.html'],
      ['コナラ', '葉は先端寄りで幅が広く、縁にはっきりとしたギザギザが並びます。葉裏に細かな毛が残ることがあるので、裏面も写しましょう。', '大阪府立環境農林水産総合研究所', 'https://www.knsk-osaka.jp/zukan/zukan_database/tree/c420a381cb9567d/fc178da20f6953e.html'],
      ['クヌギ', '葉が細長く、縁のギザギザが針のように突き出ます。葉の縁を横から写すと、刻みの形を比べられます。', '三重県林業研究所', 'https://www.pref.mie.lg.jp/RINGI/HP/m0135700160.htm']
    ]
  },
  {
    name: '冬も緑の厚い葉',
    question: '同じ枝の葉を数枚見て、葉の幅、縁の刻み、葉脈の分かれ方を比べます。',
    entries: [
      ['クスノキ', '付け根の近くから伸びる3本の葉脈が目立ちます。縁はゆるく波打ち、葉脈の分かれ目に小さなふくらみが見られます。', '近畿地方整備局', 'https://www.kkr.mlit.go.jp/rokko/pr_media/plant/group/info/pdf/syoku-50.pdf#page=65'],
      ['アラカシ', '幅のある葉で、先端側の半分に大きく粗いギザギザが並びます。', '近畿中国森林管理局', 'https://www.rinya.maff.go.jp/kinki/siga/mori-enjoy/okusimasyokubutu/arakasi.html'],
      ['シラカシ', '葉は細長く、先端側には細かく浅いギザギザが並びます。アラカシと比べるときは、葉の幅と刻みの大きさを見ます。', '近畿地方整備局', 'https://www.kkr.mlit.go.jp/rokko/rokko/vegetation/sp/033/index.html']
    ]
  },
  {
    name: '葉が落ちて冬芽が見える',
    question: '枝先の芽が分かる接写と、芽の並びが分かる少し引いた写真を、同じ枝で撮ります。',
    entries: [
      ['イチョウ', '短い枝の先に、褐色のうろこが重なった円すい形の芽を探します。扇形の落ち葉も参考になります。', '北海道森林管理局', forestGuide + '07_ityou.html'],
      ['ケヤキ', '先端がとがった小さな芽が、枝に左右交互につきます。芽と枝のつき方をまとめて写しましょう。', '北海道森林管理局', forestGuide + '28_keyaki.html'],
      ['コナラ', '枝の先に芽がいくつか集まり、中心の芽が少し大きく見えます。似たナラ類もあるので、春に同じ木の葉を見比べましょう。', '北海道森林管理局', forestGuide + '31_konara.html']
    ]
  }
];

export function attachTreeGuide({select, list, hint, onChoose}) {
  groups.forEach((group,index) => select.add(new Option(group.name,String(index))));
  function render() {
    const group = groups[select.selectedIndex];
    hint.textContent = group.question;
    list.replaceChildren();
    for (const [name, text, source, url] of group.entries) {
      const row = document.createElement('li');
      const heading = document.createElement('strong');
      heading.textContent = name;
      const description = document.createElement('p');
      description.textContent = text;
      const actions = document.createElement('div');
      const reference = document.createElement('a');
      reference.href = url;
      reference.target = '_blank';
      reference.rel = 'noopener noreferrer';
      reference.textContent = source;
      reference.setAttribute('aria-label',name+'の参考資料　'+source+'（新しいタブ）');
      const choose = document.createElement('button');
      choose.type = 'button';
      choose.className = 'fe-key-use';
      choose.textContent = '候補にする';
      choose.setAttribute('aria-label',name+'を候補にする');
      choose.addEventListener('click', () => onChoose(name));
      actions.append(reference,choose);
      row.append(heading,description,actions);
      list.append(row);
    }
  }
  render();
  select.addEventListener('change',render);
}

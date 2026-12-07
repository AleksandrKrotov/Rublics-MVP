// SVG-персонаж из частей: ноги и обувь, туловище и одежда, руки, голова (глаза, рот, причёска, головной убор).
// Рисовка и система жестов основаны на работе moti4k (github.com/moti4k/Rublics, web/js/avatar.js),
// переписаны на React/TypeScript; цвета — палитра макетов design/.
// Компонент без хуков: рендерится на сервере. Части помечены data-part — их двигает клиентский
// src/lib/character/motion.ts только по событию (жест, реплика), без постоянных циклов.
import type { Look } from "@/content/character";
import { isLight, resolveAppearance, type Appearance, type WornCodes } from "@/lib/character/appearance";

export type Emotion = "neutral" | "happy" | "thinking";

const OUTLINE = "#3d3d3d";
const SOCK = "#ececE8";
const SOLE = "#f1f1ee";

const CHINS = [
  "M103 86C99 105 101 130 113 143C124 156 143 159 158 148C175 137 179 114 175 90Z",
  "M105 83C99 106 103 135 116 149C128 162 146 160 159 146C174 130 178 107 172 86Z",
  "M103 87C99 106 102 132 111 145C119 152 145 158 159 148C174 135 178 111 174 88Z",
  "M102 87C98 105 104 127 115 141L137 157C147 158 165 139 171 123C179 106 175 91 172 87Z",
  "M104 84C98 104 103 124 111 138C122 145 125 155 138 157C151 155 161 143 168 130C177 113 176 95 172 86Z",
];

const BACK_HAIR = [
  "",
  "",
  "M93 78C89 110 87 133 96 153L116 157L112 94L162 91L161 155L181 148C189 115 189 82 173 62Z",
  "M97 76C84 113 89 162 73 177C97 186 120 174 122 155L167 154C177 170 192 174 204 168C181 144 190 102 174 69Z",
  "M172 79C194 62 217 74 211 96C207 110 220 121 214 137C195 126 192 105 180 99Z",
  "M95 85C80 89 82 109 93 115L181 114C192 97 185 83 174 79Z",
];

const FRONT_HAIR = [
  "M100 111C91 92 95 69 108 61C124 48 157 51 171 67C181 77 184 96 175 113L168 90C151 84 124 84 108 93L106 113Z",
  "M99 110C88 93 90 70 104 59C113 45 134 49 145 44C153 40 157 37 160 40L158 51C181 50 191 72 181 103L172 115L169 84C148 93 134 79 125 75C120 94 108 88 106 107L105 116Z",
  "M96 117C87 102 92 76 102 65C117 48 147 48 167 61C184 74 185 99 177 120L168 114L166 87C151 91 129 83 119 77C114 97 104 99 104 117Z",
  "M97 115C87 93 93 67 109 57C130 43 158 49 173 64C185 78 185 100 177 117L168 110L165 78C147 85 132 78 123 69C118 91 110 95 105 111Z",
  "M99 111C88 86 102 60 121 56C148 46 174 60 180 81C184 94 181 107 175 117L166 104L162 78C142 86 123 79 115 80L106 113Z",
  "M98 113C86 112 82 100 88 92C76 85 81 70 93 67C88 53 105 45 114 50C121 36 136 42 141 47C150 34 169 43 170 54C187 50 196 66 188 77C200 86 190 102 178 105L171 117L167 85C153 90 145 78 135 82C124 91 118 80 110 90L107 115Z",
];

const testId = (code: string | null) => (code ? { "data-testid": `wear-${code}` } : {});

function Legs({ a }: { a: Appearance }) {
  const { bottom, skin } = a;
  if (bottom.style === "skirt" || bottom.style === "shorts") {
    const skirt = bottom.style === "skirt";
    return (
      <g {...testId(bottom.code)}>
        {skirt ? (
          <>
            <path d="M115 260L117 320L133 323L143 267L155 319L171 316L165 258Z" fill={skin.base} />
            <path d="M117 300L118 325L132 326L135 303M154 301L156 322L171 320L168 299" fill={SOCK} />
            <path d="M106 231L94 275C118 283 153 284 180 270L164 230Z" fill={bottom.color} />
            <path d="M117 240L112 274M136 241L135 277M156 239L161 274" stroke={bottom.shade} strokeOpacity=".6" strokeWidth="2" />
          </>
        ) : (
          <>
            <path d="M103 250L113 316L131 321L135 254M147 255L155 319L174 315L171 248" fill={skin.base} />
            <path d="M111 298L114 322L132 325L134 301M153 299L156 324L174 320L172 296" fill={SOCK} />
            <path d="M102 231L101 273L133 278L140 254L148 276L177 270L168 230Z" fill={bottom.color} />
            <path d="M111 264L132 268M152 266L169 263" stroke="#ffffff" strokeOpacity=".5" strokeWidth="2" />
          </>
        )}
      </g>
    );
  }
  return (
    <g {...testId(bottom.code)}>
      <path d="M101 236C98 257 102 289 109 322L134 324L139 270L150 322L176 318C175 284 180 260 169 236Z" fill={bottom.color} />
      <path d="M139 251L139 270M111 267L118 313M165 264L164 309" fill="none" stroke={bottom.shade} strokeOpacity=".7" strokeWidth="2" />
      {bottom.style === "jeans" && <path d="M108 314L134 316L134 326L109 325M149 314L176 310L177 321L151 325" fill="#ffffff" fillOpacity=".16" />}
      {bottom.style === "cargo" && (
        <g fill={bottom.shade}>
          <path d="M103 268H118L119 288H104Z" />
          <path d="M160 266H174L173 286H159Z" />
        </g>
      )}
    </g>
  );
}

function Foot({ side, a }: { side: "left" | "right"; a: Appearance }) {
  const { shoes } = a;
  const stripe = isLight(shoes.color) ? "#a3a3a3" : "#ffffff";
  const left = side === "left";
  return (
    <g data-part={`foot-${side}`}>
      {shoes.style === "boots" && <path d={left ? "M108 304H135V326H108Z" : "M150 302H177V322H150Z"} fill={shoes.color} />}
      <g stroke={OUTLINE} strokeWidth="1.4" strokeLinejoin="round">
        <path
          d={left ? "M109 320C107 325 99 328 97 335L98 342L136 341L136 324L125 320Z" : "M151 320L151 339L185 339L187 333C181 326 174 325 171 318Z"}
          fill={shoes.color}
        />
        <path d={left ? "M98 336L136 335L136 342L97 343Z" : "M151 334L186 333L187 339L150 340Z"} fill={SOLE} />
      </g>
      {shoes.style === "sneakers" && (
        <path d={left ? "M111 326L124 327M108 330L122 332" : "M159 325L173 325M162 329L177 329"} stroke={stripe} strokeOpacity=".85" strokeWidth="2" strokeLinecap="round" />
      )}
    </g>
  );
}

function Torso({ a }: { a: Appearance }) {
  const { top } = a;
  return (
    <g {...testId(top.code)}>
      <path d="M113 161C124 156 150 156 163 164L172 188L169 241C150 250 117 246 102 238L107 192L101 176Z" fill={top.color} />
      <path d="M105 223C117 231 154 232 170 227L169 241C149 250 119 246 102 238Z" fill={top.shade} />
      <path d="M112 187L109 214M164 190L166 217M120 231L135 233" fill="none" stroke={top.shade} strokeWidth="2" strokeLinecap="round" />
      {top.style === "hoodie" && (
        <>
          <path d="M113 164C104 149 119 143 128 146L152 146C168 146 174 157 164 169L150 181L128 181Z" fill={top.shade} />
          <path d="M124 164L130 178L149 177L157 163" fill="none" stroke="#ffffff" strokeOpacity=".35" strokeWidth="3" />
          <path d="M128 177L125 203M151 177L154 201" stroke="#ffffff" strokeOpacity=".85" strokeWidth="2" strokeLinecap="round" />
          <path d="M120 212L115 227C127 233 147 234 158 229L155 214Z" fill={top.shade} />
        </>
      )}
      {top.style === "jacket" && (
        <>
          <path d="M124 159L140 170L151 158L159 235L119 237Z" fill="#f7f7f5" />
          <path d="M118 159L109 175L127 191L120 236L137 198L130 166M156 160L168 178L153 193L158 235L141 197L148 166" fill={top.shade} />
          <circle cx="143" cy="208" r="2" fill="#ffca04" />
        </>
      )}
      {top.style === "shirt" && (
        <>
          <path d="M121 159L139 168L154 157L158 172L147 181L139 170L129 181L117 173Z" fill={top.shade} />
          <path d="M139 173L140 229" stroke={top.shade} strokeWidth="1.5" />
          <g fill={isLight(top.color) ? "#757575" : "#f1f1ee"}>
            <circle cx="140" cy="187" r="1.4" />
            <circle cx="140" cy="199" r="1.4" />
            <circle cx="140" cy="211" r="1.4" />
          </g>
        </>
      )}
      {top.style === "sweatshirt" && (
        <>
          <path d="M120 160C122 179 151 181 157 160" fill="none" stroke={top.shade} strokeWidth="5" />
          <path d="M151 195L160 195L160 205L151 205Z" fill="#ffca04" />
          <path d="M154 198L157 201L154 203" fill="none" stroke={top.shade} strokeWidth="1.5" />
        </>
      )}
    </g>
  );
}

function Arms({ a }: { a: Appearance }) {
  const { top, skin, accessory } = a;
  return (
    <>
      <g data-part="arm-left">
        <path d="M112 165C98 161 91 173 87 186L76 217C75 226 84 232 92 226L110 200Z" fill={top.color} />
        <path d="M79 211L94 217" stroke={top.shade} strokeWidth="3" />
        <path
          d="M78 218C74 224 70 239 75 244C79 247 81 242 81 239C83 249 87 246 87 241C91 247 94 243 92 236L90 227L94 220Z"
          fill={skin.base}
          stroke={skin.shade}
          strokeWidth="1.3"
        />
        {accessory?.style === "watch" && (
          <g {...testId(accessory.code)}>
            <path d="M78 223L91 229" stroke={OUTLINE} strokeWidth="6" />
            <ellipse cx="85" cy="226" rx="4.5" ry="5" fill="#ffffff" stroke={OUTLINE} strokeWidth="1.5" />
            <path d="M85 223L85 226L87 227" fill="none" stroke={OUTLINE} strokeWidth="1" />
          </g>
        )}
      </g>
      <g data-part="arm-right">
        <path d="M161 166C175 161 186 177 190 190L200 215L187 226L168 202Z" fill={top.color} />
        <path d="M185 211L197 205" stroke={top.shade} strokeWidth="3" />
        <path
          d="M188 218C186 225 182 232 174 235C171 239 175 242 181 240C183 247 189 243 193 239L200 227L197 217Z"
          fill={skin.base}
          stroke={skin.shade}
          strokeWidth="1.3"
        />
      </g>
    </>
  );
}

function Mouth({ emotion }: { emotion: Emotion }) {
  return (
    <>
      <g data-part="mouth-rest">
        {emotion === "happy" ? (
          <>
            <path d="M123 131Q139 143 154 129C151 148 131 151 123 131Z" fill="#743e3c" />
            <path d="M126 133Q139 140 151 132L149 138Q138 143 129 137Z" fill="#ffffff" />
          </>
        ) : emotion === "thinking" ? (
          <path d="M130 137Q140 132 148 135" fill="none" stroke="#854c45" strokeWidth="2.2" strokeLinecap="round" />
        ) : (
          <>
            <path d="M125 132Q140 143 153 130" fill="none" stroke="#854c45" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M130 139Q139 143 146 138" fill="none" stroke="#ffffff" strokeOpacity=".3" strokeWidth="1.5" />
          </>
        )}
      </g>
      <g data-part="mouth-talk" opacity="0">
        <ellipse data-part="mouth-opening" cx="139" cy="136" rx="6" ry="3" fill="#743e3c" />
        <path data-part="mouth-teeth" d="M134 133Q139 136 144 133L143 135Q139 137 135 135Z" fill="#ffffff" />
      </g>
    </>
  );
}

function HeadWear({ a }: { a: Appearance }) {
  const { head, accessory } = a;
  return (
    <>
      {head?.style === "cap" && (
        <g {...testId(head.code)}>
          <path d="M99 93C96 62 116 46 140 46C165 46 184 62 181 91C160 81 122 81 99 93Z" fill={head.color} />
          <path d="M150 85C172 80 199 83 207 91C201 97 177 97 152 95Z" fill={head.shade} />
          <path d="M140 47V84" stroke={head.shade} strokeWidth="1.5" strokeOpacity=".7" />
          <circle cx="140" cy="47" r="3" fill={head.shade} />
        </g>
      )}
      {head?.style === "beanie" && (
        <g {...testId(head.code)}>
          <path d="M97 96C94 58 116 41 140 41C164 41 186 58 183 94Z" fill={head.color} />
          <path d="M95 88C120 78 160 78 185 86L186 100C160 92 120 92 94 102Z" fill={head.shade} />
          <path d="M115 52V86M128 46V82M141 44V80M154 46V80M167 52V83" stroke={head.shade} strokeOpacity=".45" strokeWidth="1.5" />
          <circle cx="140" cy="38" r="7" fill="#ffffff" />
        </g>
      )}
      {accessory?.style === "glasses" && (
        <g fill="none" stroke={OUTLINE} strokeWidth="2.2" {...testId(accessory.code)}>
          <path d="M106 102L100 101M169 101L179 98M132 105Q138 101 143 104" />
          <path d="M109 100Q120 96 131 100L130 114Q119 120 109 113ZM144 99Q156 95 167 98L167 111Q156 118 146 112Z" />
        </g>
      )}
      {accessory?.style === "glasses_round" && (
        <g stroke={accessory.color} strokeWidth="2.4" {...testId(accessory.code)}>
          <circle cx="120" cy="106" r="10" fill="#ffffff" fillOpacity=".25" />
          <circle cx="156" cy="105" r="10" fill="#ffffff" fillOpacity=".25" />
          <path d="M130 106Q138 101 146 105M110 104L101 102M166 104L176 101" fill="none" />
        </g>
      )}
      {accessory?.style === "headphones" && (
        <g {...testId(accessory.code)}>
          <path d="M96 108C86 46 188 40 181 106" fill="none" stroke={accessory.color} strokeWidth="6" />
          <rect x="90" y="100" width="14" height="25" rx="6" fill={accessory.color} />
          <rect x="173" y="98" width="14" height="25" rx="6" fill={accessory.color} />
          <path d="M94 106V119M183 104V117" stroke="#ffffff" strokeOpacity=".35" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
    </>
  );
}

function Head({ a, emotion }: { a: Appearance; emotion: Emotion }) {
  const { skin, hair } = a;
  return (
    <g data-part="head">
      <g transform="rotate(-4 139 108)">
        {BACK_HAIR[hair.style] && <path d={BACK_HAIR[hair.style]} fill={hair.color} />}
        <path d="M125 144L124 164Q139 179 153 162L151 142Z" fill={skin.base} />
        <path d="M126 145Q137 160 152 145L152 155Q137 167 125 153Z" fill={skin.shade} />
        <ellipse cx="101" cy="113" rx="8" ry="12" fill={skin.base} />
        <ellipse cx="176" cy="112" rx="7" ry="12" fill={skin.base} />
        <path d="M99 110Q105 107 104 118M176 109Q171 108 173 117" fill="none" stroke={skin.shade} strokeWidth="2" />
        <path d={CHINS[a.face] ?? CHINS[0]} fill={skin.base} />
        <path d="M169 93C173 119 166 139 149 150C172 144 180 117 174 90Z" fill={skin.shade} opacity=".5" />
        <g fill={skin.blush} opacity=".35">
          <ellipse cx="116" cy="123" rx="8" ry="4" />
          <ellipse cx="161" cy="121" rx="7" ry="4" />
        </g>
        <g data-part="eyes">
          <g fill="#ffffff">
            <path d="M110 105Q119 99 128 105Q121 114 112 109Z" />
            <path d="M146 104Q156 98 165 104Q159 113 148 108Z" />
          </g>
          <g fill="#2b2b2b">
            <ellipse cx="121" cy="106" rx="3.5" ry="4.5" />
            <ellipse cx="155" cy="105" rx="3.5" ry="4.5" />
          </g>
          <g fill="#ffffff">
            <circle cx="122" cy="104" r="1.1" />
            <circle cx="156" cy="103" r="1.1" />
          </g>
        </g>
        <path d="M110 105Q119 99 128 105M146 104Q156 98 165 104" fill="none" stroke={OUTLINE} strokeWidth="1.4" strokeLinecap="round" />
        <path
          d={emotion === "thinking" ? "M111 96Q119 89 127 94M148 92L162 97" : "M111 95Q119 91 127 95M148 94Q156 90 164 94"}
          fill="none"
          stroke={hair.color}
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path d="M139 109L135 121Q140 126 145 121" fill="none" stroke={skin.shade} strokeWidth="2" strokeLinecap="round" />
        <Mouth emotion={emotion} />
        <path d={FRONT_HAIR[hair.style] ?? FRONT_HAIR[0]} fill={hair.color} />
        {!a.head && (
          <path d="M105 76Q123 58 143 64M114 69Q139 51 159 64M167 70L173 83" fill="none" stroke={hair.light} strokeWidth="2.4" strokeLinecap="round" opacity=".65" />
        )}
        <HeadWear a={a} />
      </g>
    </g>
  );
}

/** Предметы для жестов: монета (покупка), чек (продажа), капля (облегчение), звёзды (победа). Скрыты, пока жест не идёт. */
function GestureProps() {
  return (
    <>
      <g data-part="coin" opacity="0">
        <circle cx="202" cy="202" r="12" fill="#ffca04" stroke="#b88c32" strokeWidth="1.5" />
        <path d="M199 209V195H204Q211 200 204 203H196M197 206H205" fill="none" stroke="#7a5b00" strokeWidth="1.8" strokeLinecap="round" />
      </g>
      <g data-part="receipt" opacity="0">
        <path d="M185 177H207V216L203 213L199 216L195 213L191 216L185 213Z" fill="#ffffff" stroke="#522c80" strokeWidth="1.5" />
        <path d="M190 184H202M190 190H199M190 196H202" stroke="#522c80" strokeWidth="1.5" />
      </g>
      <g data-part="sweat" opacity="0">
        <path d="M191 81Q177 101 189 104Q203 102 191 81Z" fill="#3b82f6" fillOpacity=".7" />
      </g>
      <g data-part="stars" opacity="0" fill="#ffca04" stroke="#e6a800" strokeWidth="1">
        <path d="M78 67L81 75L89 78L81 81L78 89L75 81L67 78L75 75Z" />
        <path d="M194 42L197 49L204 52L197 55L194 62L191 55L184 52L191 49Z" />
        <path d="M208 135L210 141L216 143L210 145L208 151L206 145L200 143L206 141Z" />
      </g>
    </>
  );
}

type Props =
  | { look: Look; worn?: WornCodes; emotion?: Emotion; label?: string; variant?: "full"; width?: number; size?: never }
  | { look: Look; worn?: WornCodes; emotion?: Emotion; label?: string; variant: "portrait"; size?: number; width?: never };

const FULL = { x: 55, y: 30, w: 165, h: 320 };
const PORTRAIT = { x: 82, y: 40, w: 116, h: 116 };

/**
 * Персонаж: во весь рост (variant="full", ширина width) или портрет — голова и плечи (variant="portrait", size).
 * look — Profile.baseLook, worn — надетое из гардероба (wornItems). Анимация — CharacterMotion / useCharacterMotion.
 */
export function CharacterAvatar(props: Props) {
  const a = resolveAppearance(props.look, props.worn);
  const emotion = props.emotion ?? "neutral";
  const full = props.variant !== "portrait";
  const box = full ? FULL : PORTRAIT;
  const w = full ? (props.width ?? 114) : (props.size ?? 40);
  const h = (w * box.h) / box.w;
  return (
    <svg
      viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
      width={w}
      height={h}
      role="img"
      aria-label={props.label ?? (full ? "Твой персонаж" : "Аватар")}
      focusable="false"
      className={full ? "block overflow-visible" : "block"}
      data-testid={full ? "character-figure" : "character-face"}
      data-character=""
    >
      {full && <ellipse cx="141" cy="342" rx="50" ry="5" fill="#000000" opacity=".1" />}
      <g data-part="actor">
        <Legs a={a} />
        <Foot side="left" a={a} />
        <Foot side="right" a={a} />
        <Torso a={a} />
        <Arms a={a} />
        <Head a={a} emotion={emotion} />
      </g>
      {full && <GestureProps />}
    </svg>
  );
}

const iris = {
  common: "鸢尾",
  latin: "Iris",
  gesture: "向外铺开的花瓣和弯曲的茎",
  poem: "把安静慢慢打开。",
  draw: () => `
    <path class="stem" d="M186 311C176 273 179 244 162 202S146 148 156 118"/>
    <path class="leaf" d="M176 258C153 231 133 201 117 171C142 181 167 215 176 258Z"/>
    <path class="leaf" d="M178 286C181 246 202 222 218 213C204 244 190 272 178 286Z"/>
    <path class="shadow" d="M155 126C128 103 111 116 90 133C69 149 53 148 39 144C47 171 74 179 104 161C130 145 145 146 155 126Z"/>
    <path class="petal" d="M153 123C129 98 124 72 135 53C142 41 155 49 158 37C177 44 190 66 177 89C172 99 166 107 153 123Z"/>
    <path class="light" d="M153 118C169 77 184 58 203 63C221 59 233 74 228 88C223 110 183 118 153 118Z"/>
    <path class="petal" d="M153 121C177 105 193 106 219 123C241 134 256 129 262 119C272 154 239 177 206 162C186 152 169 128 153 121Z"/>
    <path class="shadow" d="M158 118C151 131 145 143 138 158C132 168 123 166 120 156C116 139 128 124 158 118Z"/>
    <path class="heart" d="M151 122C143 113 137 110 130 112C128 108 138 104 147 107C151 108 154 108 158 107C166 104 174 108 178 114C168 115 163 120 151 122Z"/>
    <path class="vein" d="M154 107Q145 78 151 56M170 107Q192 94 208 78M163 121C190 123 215 149 244 142M145 122Q111 127 82 149M146 133Q132 146 130 153"/>`,
};

const cosmos = {
  common: "波斯菊",
  latin: "Cosmos",
  gesture: "细茎和疏朗的薄瓣",
  poem: "风经过，也留下一点形状。",
  draw: () => `
    <path class="stem" d="M143 311C169 262 136 239 158 191C169 169 186 152 179 122"/>
    <path class="leaf" d="M152 238C138 213 117 214 111 194C132 204 146 208 152 238Z"/>
    <path class="leaf" d="M151 268C170 241 188 247 198 231C181 233 164 241 151 268Z"/>
    <g transform="translate(176 109) rotate(11) scale(1 .74)">
    ${[0, 46, 92, 137, 180, 228, 272, 315].map((angle, i) => `
      <g transform="rotate(${angle}) scale(${i % 3 === 0 ? .9 : 1})">
        <path class="${i % 2 ? "light" : "petal"}" d="M-4-6C-14-21-28-39-29-54Q-30-64-24-69Q-19-73-14-72Q-8-79-1-75Q7-81 13-75Q25-79 29-67C32-49 19-25 6-7Z"/>
        <path class="vein" d="M0-12Q-15-36-18-61M3-13Q15-41 16-61"/>
      </g>`).join("")}
      <path class="heart" d="M-14-8Q-6-19 9-15Q21-10 18 3Q12 17-2 16Q-16 14-19 2Z"/>
      <path class="pollen" d="M-10-2h.1M-6 5h.1M0-7h.1M3 2h.1M10-3h.1M10 7h.1M0 10h.1"/>
    </g>`,
};

const poppy = {
  common: "虞美人",
  latin: "Poppy",
  gesture: "明快打开的杯形花瓣",
  poem: "让一束光停在这里。",
  draw: () => `
    <path class="stem" d="M153 310C149 263 177 219 163 181C158 163 144 147 144 125"/>
    <path class="leaf" d="M164 226C154 214 143 208 130 203L132 198L118 198L119 192L101 190C110 204 134 220 164 226Z"/>
    <path class="leaf" d="M154 276C160 255 174 240 187 228L190 234L207 224L206 232L220 230C205 253 182 257 154 276Z"/>
    <path class="shadow" d="M151 136C115 124 88 99 89 66C91 47 104 53 112 44C122 49 127 38 137 41C145 34 157 39 168 46C175 46 183 56 182 70C182 92 163 115 151 136Z"/>
    <path class="light" d="M149 128C157 87 182 54 207 52C218 54 225 47 232 55C244 54 248 64 246 76C243 101 196 132 149 128Z"/>
    <path class="petal" d="M147 134C116 119 90 116 72 91C64 82 51 87 49 98C40 104 44 116 49 122C55 149 100 170 128 153C138 148 141 142 147 134Z"/>
    <path class="petal" d="M148 135C174 124 190 117 211 116C224 111 235 116 238 124C251 128 244 140 237 147C216 172 171 175 148 135Z"/>
    <path class="heart" d="M126 126Q126 115 135 111Q140 99 150 104Q159 101 164 113Q176 115 173 127Q161 142 144 141Q128 138 126 126Z"/>
    <path class="vein" d="M145 108Q126 94 118 62M166 110Q191 81 220 66M130 138C104 146 79 130 60 111M166 143Q195 157 225 135"/>
    <path class="pollen" d="M136 122h.1M140 131h.1M145 114h.1M148 125h.1M154 131h.1M158 116h.1M164 124h.1"/>`,
};

const dahlia = {
  common: "大丽花",
  latin: "Dahlia",
  gesture: "层叠的尖瓣和清楚的转折",
  poem: "在安静处，留一点火。",
  draw: () => `
    <path class="stem" d="M164 313C166 260 144 241 155 196C159 180 162 157 159 138"/>
    <path class="leaf" d="M156 229C134 223 116 214 102 199L104 195L88 187L90 183L76 170L93 174L97 170L113 179L117 176C136 188 144 207 156 229Z"/>
    <path class="leaf" d="M158 265C169 241 183 225 201 215L205 217L221 208L223 211L240 207L228 220L229 225L215 234L214 239C196 251 175 250 158 265Z"/>
    <path class="vein" d="M94 182Q125 195 151 224M166 255Q193 231 222 220"/>
    <g transform="translate(155 119) rotate(-13) scale(1 .88)">
    ${[1, .73, .47].map((size, layer) =>
      `<g transform="rotate(${layer * 13}) scale(${size})">` +
      Array.from({ length: layer === 2 ? 9 : 14 }, (_, i) => {
        const total = layer === 2 ? 9 : 14;
        const length = i % 3 === 1 ? .88 : i % 3 === 2 ? .96 : 1;
        return `<g transform="rotate(${i * 360 / total}) scale(1 ${length})">
          <path class="${["shadow", "petal", "light"][layer]}" d="M-5 7C-19-12-22-39-12-62Q-6-74 0-91C18-62 22-41 15-18Q10-3 3 8Z"/>
          <path class="vein" d="M0-12Q8-45 1-75"/>
        </g>`;
      }).join("") + "</g>"
    ).join("")}
      <path class="heart" d="M-13-1Q-13-11-5-10Q0-20 5-11Q16-11 14 1Q18 11 7 13Q0 21-7 12Q-16 11-13-1Z"/>
      <path class="pollen" d="M-7 1h.1M-3-6h.1M-2 8h.1M1 1h.1M7-5h.1M7 5h.1"/>
    </g>`,
};

export const moods = {
  airy: { label: "轻盈", flower: cosmos },
  open: { label: "舒展", flower: iris },
  bright: { label: "明亮", flower: poppy },
  sharp: { label: "有棱角", flower: dahlia },
};

export const sampleColors = ["#333c69", "#bc6d43", "#d6c5a5"];

function mix(hex, rgb, ratio) {
  const channels = [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16));
  return "#" + channels.map((value, i) =>
    Math.round(value * (1 - ratio) + rgb[i] * ratio).toString(16).padStart(2, "0")
  ).join("");
}

export function flowerGraphic(flower, main, accent, paper = false) {
  const fills = paper
    ? { petal: "#fff", light: "#fff", shadow: "#fff", heart: "#fff", leaf: "#fff" }
    : {
        petal: main, light: mix(main, [255, 248, 224], .38), shadow: mix(main, [28, 30, 44], .24),
        heart: accent, leaf: "#667650",
      };
  const shapeClass = paper ? "receipt-blossom" : "screen-blossom";
  const line = paper ? "#000" : "#302c26";
  const hairline = paper ? "#000" : mix(main, [253, 238, 190], .55);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="20 13 253 308" role="img" aria-label="${flower.common}">
    <style>
      .${shapeClass} path { stroke-linecap: round; stroke-linejoin: round; }
      .${shapeClass} .stem { fill: none; stroke: ${paper ? line : "#47593d"}; stroke-width: ${paper ? 3.1 : 2.7}; }
      .${shapeClass} .petal,.${shapeClass} .light,.${shapeClass} .shadow,.${shapeClass} .heart,.${shapeClass} .leaf { stroke: ${line}; stroke-width: ${paper ? 1.8 : .9}; }
      .${shapeClass} .petal { fill: ${fills.petal}; }
      .${shapeClass} .light { fill: ${fills.light}; }
      .${shapeClass} .shadow { fill: ${fills.shadow}; }
      .${shapeClass} .heart { fill: ${fills.heart}; }
      .${shapeClass} .leaf { fill: ${fills.leaf}; }
      .${shapeClass} .vein { fill: none; stroke: ${hairline}; stroke-width: ${paper ? 1.4 : 1}; }
      .${shapeClass} .pollen { fill: none; stroke: ${line}; stroke-width: 3; }
    </style>
    <g class="${shapeClass}">${flower.draw()}</g></svg>`;
}

export const demoFlowers = [
  { id: "D001", flower: iris, moods: ["open"], textures: ["structured"], shapes: ["spread"], colors: ["#565c8e", "#667650", "#bc6d43"] },
  { id: "D002", flower: cosmos, moods: ["airy"], textures: ["sheer"], shapes: ["branching"], colors: ["#d69bad", "#667650", "#cc9b46"] },
  { id: "D003", flower: poppy, moods: ["bright"], textures: ["sheer"], shapes: ["cupped"], colors: ["#c75036", "#667650", "#543832"] },
  { id: "D004", flower: dahlia, moods: ["sharp"], textures: ["layered"], shapes: ["round"], colors: ["#333c69", "#667650", "#bc6d43"] },
].map(entry => ({
  ...entry,
  name: entry.flower.common,
  anchor: entry.flower.gesture,
  flowerLanguage: entry.flower.poem,
}));

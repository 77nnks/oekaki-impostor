// 試しの絵(目録が空のとき・絵を読み込めないとき用)。図形を組み合わせて、パレットの色で描く。
import { ART_HEIGHT, ART_WIDTH } from "../../shared/src/art";

export function drawSampleArt(id: string, palette: readonly string[]): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = ART_WIDTH;
  c.height = ART_HEIGHT;
  const g = c.getContext("2d")!;
  const p = (i: number) => palette[i % palette.length];
  if (id === "sample-park") park(g, p);
  else room(g, p);
  return c;
}

type Pal = (i: number) => string;

function room(g: CanvasRenderingContext2D, p: Pal) {
  g.fillStyle = p(0); // 壁
  g.fillRect(0, 0, ART_WIDTH, 700);
  g.fillStyle = p(1); // 床
  g.fillRect(0, 700, ART_WIDTH, 324);
  // 窓
  g.fillStyle = p(9);
  g.fillRect(960, 110, 420, 360);
  g.fillStyle = p(3);
  g.fillRect(985, 135, 175, 310);
  g.fillRect(1180, 135, 175, 310);
  // ソファ
  g.fillStyle = p(4);
  roundRect(g, 140, 470, 620, 260, 40);
  g.fillStyle = p(10);
  roundRect(g, 180, 400, 540, 150, 40);
  // クッション
  g.fillStyle = p(11);
  roundRect(g, 220, 450, 150, 110, 30);
  g.fillStyle = p(5);
  roundRect(g, 540, 450, 150, 110, 30);
  // 鉢植え
  g.fillStyle = p(2);
  g.beginPath();
  g.moveTo(1040, 820);
  g.lineTo(1200, 820);
  g.lineTo(1170, 960);
  g.lineTo(1070, 960);
  g.fill();
  g.fillStyle = p(6);
  for (const [x, y, r] of [[1120, 700, 90], [1050, 760, 70], [1190, 760, 70]]) circle(g, x, y, r);
  // 猫
  g.fillStyle = p(8);
  circle(g, 420, 860, 90);
  circle(g, 500, 790, 55);
  tri(g, 470, 750, 485, 700, 505, 745);
  tri(g, 510, 745, 530, 700, 540, 755);
  // ラグ
  g.fillStyle = p(7);
  g.globalAlpha = 0.8;
  g.beginPath();
  g.ellipse(760, 940, 300, 55, 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  // 額
  g.fillStyle = p(1);
  g.fillRect(250, 120, 300, 210);
  g.fillStyle = p(3);
  g.fillRect(270, 140, 260, 170);
  g.fillStyle = p(6);
  tri(g, 280, 300, 380, 190, 470, 300);
}

function park(g: CanvasRenderingContext2D, p: Pal) {
  g.fillStyle = p(0); // 空
  g.fillRect(0, 0, ART_WIDTH, ART_HEIGHT);
  g.fillStyle = p(3); // 太陽
  circle(g, 1300, 170, 90);
  g.fillStyle = p(6); // 雲
  for (const [x, y, r] of [[300, 160, 60], [370, 140, 75], [450, 165, 55], [800, 230, 45], [860, 215, 60]]) circle(g, x, y, r);
  g.fillStyle = p(9); // 遠くの丘
  g.beginPath();
  g.ellipse(400, 760, 700, 260, 0, Math.PI, 0);
  g.fill();
  g.fillStyle = p(1); // 芝生
  g.fillRect(0, 640, ART_WIDTH, 384);
  g.fillStyle = p(8); // 小道
  g.beginPath();
  g.moveTo(640, 1024);
  g.quadraticCurveTo(760, 820, 1000, 640);
  g.lineTo(1080, 640);
  g.quadraticCurveTo(900, 840, 900, 1024);
  g.fill();
  // 木
  g.fillStyle = p(5);
  g.fillRect(230, 420, 60, 300);
  g.fillStyle = p(2);
  for (const [x, y, r] of [[260, 380, 130], [180, 450, 90], [340, 450, 95]]) circle(g, x, y, r);
  // ベンチ
  g.fillStyle = p(4);
  g.fillRect(1100, 700, 300, 30);
  g.fillRect(1100, 650, 300, 22);
  g.fillStyle = p(10);
  g.fillRect(1120, 730, 16, 70);
  g.fillRect(1364, 730, 16, 70);
  // 花
  for (let i = 0; i < 9; i++) {
    g.fillStyle = p(i % 2 ? 11 : 3);
    circle(g, 120 + i * 60, 900 + (i % 3) * 30, 16);
  }
  // 風船
  g.strokeStyle = p(10);
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(560, 380);
  g.lineTo(590, 620);
  g.stroke();
  g.fillStyle = p(4);
  g.beginPath();
  g.ellipse(560, 320, 50, 62, 0, 0, Math.PI * 2);
  g.fill();
}

function circle(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

function tri(g: CanvasRenderingContext2D, ...xy: number[]) {
  g.beginPath();
  g.moveTo(xy[0], xy[1]);
  g.lineTo(xy[2], xy[3]);
  g.lineTo(xy[4], xy[5]);
  g.fill();
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}

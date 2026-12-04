# texture-maker (TEXGEN)

DOS Doom (1993) 風のシームレスなプロシージャル・テクスチャを無限に自動生成する Web ツール＆エンジンです。

- **Live Demo (GitHub Pages)**: https://sinshu.github.io/texture-maker/

テクスチャをピクセル画像として保持するのではなく、**決定論的な生成命令列（`TextureProgram` JSON）** を自動構築し、トーラス空間インタープリタで実行して毎回ビット単位で同一のテクスチャを合成します。

## 主な特徴

- **命令列ベースの完全プロシージャル合成**: 34 種類の命令（`base_brick`, `base_tech_panels`, `base_ashlar`, `base_cobble`, `base_lava_rock`, `base_circuit_wall`, `recessed_window`, `armored_door`, `wall_switch`, `vertical_ribs`, `chain_fence`, `stencil_mark`, `bullet_holes`, `computer_console`, `pipe_run`, `vent_grate`, `emblem_relief`, `cracks`, `grime_drips`, `bake_lighting`, `quantize_palette` など）からなるシリアライズ可能な `TextureProgram` を自動生成・実行
- **厳密なシームレス（タイリング）対応**: 全ノイズ関数（周期的 Value / FBM / Ridged / Worley）および全描画プリミティブ・法線計算・ブルームをトーラス空間でラップ処理
- **15 種類の DOS Doom アーキタイプ**: レンガ城塞、UAC テックベース、重装甲ブラストドア、電子基板サーバーラック、壁埋め込みスイッチ盤、要塞サポート柱、緑大理石ゴシック神殿、玉石カタコンベ、工業配管、バンカーコンクリート、放射能下水道、木造地下室、錆びた縞鋼板、地獄の筋繊維肉壁、溶岩亀裂岩
- **ハイトマップ駆動のライティング & 256色パレット量子化**: 高さマップからの指向性ライティング・溝AO・スペキュラ・エミッシブブルームに加え、Doom PLAYPAL 互換 256色パレットへ Bayer 4×4 ディザリング量子化
- **柔軟なサイズ指定**: `64×128`, `64×64`, `128×128`, `Mixed`, および任意の `Custom (W×H)` に対応

## コマンド

```bash
npm install
npm run dev      # 開発サーバー起動 (http://localhost:5173)
npm run build    # 型チェック + プロダクションビルド
npm test         # コアエンジンの決定論性・シームレス性テスト
```

## 構成

- `src/engine/` — DOM 非依存の純粋 TypeScript プロシージャル生成エンジン
  - `rng.ts` — 決定論的 PRNG (Mulberry32)
  - `palette.ts` — DOS Doom 256色パレット、20種のマテリアルカラーランプ、RGB555 LUT + Bayer ディザ量子化
  - `noise.ts` — 完全周期的（シームレス）Value / FBM / Ridged / Worley ノイズ
  - `surface.ts` — トーラス空間マルチチャンネルサーフェス（Albedo / Height / Roughness / Emissive）
  - `ops.ts` — シリアライズ可能な命令セット (`TextureOp`) と `TextureProgram` 型定義
  - `interpreter.ts` — 命令列インタープリタ & ライティングベーカー
  - `composer.ts` — 「興味深い」テクスチャの命令列を自動設計するジェネレータ
- `src/ui/` — 自動生成ギャラリー、1×1 / 2×2 / 3×3 タイル切替、命令列＆JSON インスペクタ

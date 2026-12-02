import type { CSSProperties, ReactElement } from "react";

export type SplitFlapTextProps = {
  text?: string;
  words?: string[];
  flipDuration?: number;
  stagger?: number;
  cycleDelay?: number;
  charset?: string;
  flipsPerChar?: number;
  tileColor?: string;
  textColor?: string;
  tileRadius?: number | string;
  gap?: number | string;
  fontSize?: number | string;
  loop?: boolean;
  padTo?: number;
  align?: "left" | "center" | "right";
  intro?: boolean;
  glare?: number;
  depth?: number;
  order?: "left" | "right" | "center" | "random";
  tileStyle?: "board" | "minimal";
  className?: string;
  style?: CSSProperties;
};

declare function SplitFlapText(props: SplitFlapTextProps): ReactElement;

export default SplitFlapText;

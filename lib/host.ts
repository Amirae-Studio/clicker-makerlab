import { createContext } from "react";

/** The layer heights the shades can be made for, as MakerLab spells them. */
export type LayerHeight = "0.08" | "0.12" | "0.16" | "0.2";

export type HostFile = { fileName: string; coverImage: string; description?: string } & (
  | { format: "obj"; buffer: ArrayBuffer; mtl: string; printConfig?: { layerHeight: LayerHeight } }
  | { format: "zip"; buffer: ArrayBuffer }
);

/** The page the studio is embedded in. MakerLab hands files to the user itself. */
export interface Host {
  ready: boolean;
  /**
   * True once the user has the file, false if they closed the window or have no
   * exports left (MakerLab has already told them). Anything else throws.
   * `print: false` skips the printer picker, for zips, which MakerLab passes on unchanged.
   */
  exportFile(file: HostFile, options?: { print?: boolean }): Promise<boolean>;
}

/** Null on the website, where files download directly. */
export const HostContext = createContext<Host | null>(null);

export type Plan = "pro" | "commercial";
/** Prices as the host words them. Never write one in the app: they are set on the MakerLab platform. */
export type Offer = { price: string; was?: string; until?: string };

/** What the visitor owns and can buy. */
export interface Access {
  /** Only for deciding what to show. Commercial includes Pro. */
  pro: boolean;
  offers: Partial<Record<Plan, Offer>>;
  /**
   * Ask the host whether a Pro feature may run now, selling it first if needed.
   * False if the visitor closed the payment window. Anything else that stops it throws.
   */
  request(plan: Plan): Promise<boolean>;
}

/** Null on the website, where everything is free. */
export const AccessContext = createContext<Access | null>(null);

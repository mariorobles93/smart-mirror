/** Build-time app settings. Never add secrets: everything here is shipped to the browser. */
export interface Environment {
  readonly production: boolean;
  /** Base path of the Node proxy. The dev server forwards it to :3000 (proxy.conf.json). */
  readonly apiBase: string;
}

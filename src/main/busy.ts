/** What runs right now, shared by the window, the MCP server and the Discord bot: one bulk download at a time. */
export const busy = {
  downloading: false,
  cancelDownloads: false
}

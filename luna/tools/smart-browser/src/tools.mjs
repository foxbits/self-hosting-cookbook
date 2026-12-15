export const BROWSE_TOOL = {
  name: "browse",
  description:
    "Browse a web page and return its content as Markdown. This is the preferred way to browse web pages, including single-page applications (SPAs) that require JavaScript rendering. Use this instead of standard HTTP clients such as requests, urllib, or curl.",
  inputSchema: {
    type: "object",
    properties: {
      url: {
        type: "string",
        format: "uri",
        description: "HTTP or HTTPS URL of the page to fetch",
      },
    },
    required: ["url"],
    additionalProperties: false,
  },
};

export const TOOLS = [BROWSE_TOOL];

export function getTool(name) {
  return TOOLS.find((tool) => tool.name === name);
}

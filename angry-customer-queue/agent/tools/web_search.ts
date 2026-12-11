import { disableTool } from "eve/tools";
import { webSearch } from "eve/tools/web_search";
import { useDirectGoogle } from "../lib/model";

// Gemini's direct free tier rejects requests that advertise Google Search grounding.
export default useDirectGoogle ? disableTool() : webSearch({ provider: "parallel" });

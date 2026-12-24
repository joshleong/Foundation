/**
 * What a tool call is called, and which ones only look (moved out of sessions.ts so the pure readers of a run, such as
 * characters/turnModel.ts, can use them without the network).
 */

/** tools that only look: what they mention isn't something the session touched */
export const READ_ONLY = new Set(["read_board", "search", "find_images", "company", "read_file", "read_repo", "find_repo", "app_tools", "pipeline_status", "set_plan", "huddle_transcript", "slack_read", "point_at", "read_city"]);

/** a tool call, in the words a person reads */
export const TOOL_WORDS: Record<string, string> = {
  read_board: "Read the board",
  concurrent_work: "Saw who else is at work",
  search: "Searched",
  set_plan: "Updated the plan",
  find_images: "Found images",
  lay_out: "Laid out a page",
  add_section: "Added a section",
  add_note: "Wrote a note",
  add_panel: "Opened a panel",
  add_chart: "Drew a chart",
  set_chart: "Changed a chart",
  update_card: "Updated a card",
  delete_card: "Removed a card",
  copy_card: "Copied a card",
  set_page_loop: "Gave a page its recording",
  swap_sections: "Reordered sections",
  space_sections: "Set the room between sections",
  table_from_csv: "Connected a CSV to a table",
  pull_outlet: "Pulled a list into a table",
  card_outlets: "Looked at what a card gives",
  connect: "Wired apps",
  send_to_port: "Sent a value",
  find_repo: "Found the repo",
  read_repo: "Read the repo",
  app_tools: "Listed app tools",
  call_app_tool: "Called an app",
  company: "Read company systems",
  read_file: "Read a file",
  ask_person: "Asked a teammate (Hermes)",
  vision_brief: "Briefed Vision",
  reverse_engineer: "Queued reverse-engineering",
  focus: "Pointed at a card",
  start_design_pipeline: "Started a design pipeline",
  pipeline_status: "Read the pipeline",
  stage_attach: "Attached to a stage",
  stage_choose: "Chose what goes forward",
  stage_check: "Ticked the checklist",
  stage_settings: "Set up the stage",
  stage_request: "Handed off the stage",
  complete_stage: "Completed a stage",
  found_city: "Founded a city",
  read_city: "Walked round a city",
  settle_in_city: "Settled in a city",
  build_in_city: "Built in a city",
  remember_in_city: "Kept a memory",
  keep_custom: "Kept a custom",
  link_cities: "Joined two cities",
  remove_from_city: "Took something out of a city",
};

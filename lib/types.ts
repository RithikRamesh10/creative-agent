// Shapes shared by server and browser. The server converts fal's response
// snapshot into this smaller "TurnView", so the UI never depends on SDK types.
export type Media = { id: string; type: string; url: string; mime: string };

export type Task = {
  id: string;
  name: string;
  status: "queued" | "in_progress" | "completed" | "failed" | "cancelled";
  detail?: string;
};

export type Question = {
  id: string;
  text: string;
  multiple: boolean;
  allowText: boolean;
  options: { id: string; label: string; description?: string }[];
};

export type InputRequest =
  | { id: string; kind: "clarification"; prompt: string; questions: Question[] }
  | { id: string; kind: "approval"; prompt: string; detail?: string; choices: ("approve" | "reject")[] };

export type TurnView = {
  id: string;
  status: string;
  stopped: boolean; // finished, or waiting for the user
  text: string;
  tasks: Task[];
  media: Media[];
  inputs: InputRequest[];
  error?: string;
};

export type Turn = { key: string; prompt: string; attachments: string[]; view?: TurnView; error?: string };

export type Chat = { id: string; token: string; title: string };

export type Answer =
  | { kind: "approval"; decision: "approve" | "reject" }
  | { kind: "answers"; answers: { question_id: string; selected_option_ids: string[]; text?: string }[] };

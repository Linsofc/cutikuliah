import fs from "node:fs";
import path from "node:path";
import type { ProcessEventInput } from "@/app/lib/services/process-events";

const nodeTags = new Set(["startEvent", "endEvent", "intermediateCatchEvent", "intermediateThrowEvent", "boundaryEvent", "task", "userTask", "serviceTask", "scriptTask", "manualTask", "sendTask", "receiveTask", "businessRuleTask", "callActivity", "exclusiveGateway", "parallelGateway", "inclusiveGateway", "eventBasedGateway"]);
const decodeXml = (value: string) => value.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

export function bpmnElementCatalog(root = process.cwd()) {
 const files = ["Proses_Utama.bpmn", "Proses_Pengisian_Formulir.bpmn", "Proses_Pengecekan_Formulir.bpmn", "Proses_Persetujuan_SKS.bpmn"];
 const catalog = new Map<string, Map<string, string>>();
 for (const file of files) {
  const source = fs.readFileSync(path.join(root, "docs", "bpmn", file), "utf8");
  const elements = new Map<string, string>();
  for (const match of source.matchAll(/<([A-Za-z]+)\b([^>]*)>/g)) {
   if (!nodeTags.has(match[1]!)) continue;
   const attributes = match[2]!;
   const id = attributes.match(/\bid="([^"]+)"/)?.[1];
   const name = attributes.match(/\bname="([^"]*)"/)?.[1];
   if (id && name !== undefined) elements.set(id, decodeXml(name).replace(/\s+/g, " ").trim());
  }
  catalog.set(file, elements);
 }
 return catalog;
}

export function assertEventsExistInBpmn(events: ProcessEventInput[], root = process.cwd()) {
 const catalog = bpmnElementCatalog(root);
 const invalid = events.filter((event) => !catalog.get(event.bpmnFile)?.size || ![...catalog.get(event.bpmnFile)!.values()].includes(event.bpmnTask.replace(/\s+/g, " ").trim()));
 if (invalid.length) throw new Error(`Event timeline tidak cocok dengan elemen BPMN: ${invalid.map((event) => `${event.bpmnFile}: ${event.bpmnTask}`).join("; ")}`);
 return { eventCount: events.length, elementCount: [...catalog.values()].reduce((total, elements) => total + elements.size, 0) };
}

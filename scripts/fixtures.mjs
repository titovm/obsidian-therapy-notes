import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const root = resolve(".dev/Therapy-Dev");
if (
  (await realpath(root)) !== root ||
  (await readFile(root + "/.therapy-dev", "utf8")) !== "synthetic-only\n"
)
  throw Error("Missing development marker");
await mkdir(root + "/Clients");
const note = async (path, fm, text) =>
  writeFile(
    root + "/Clients/" + path + ".md",
    "---\nschema_version: 1\n" + fm + "\n---\n\n" + text + "\n",
    { flag: "wx" },
  );
for (const [i, label] of [
  "Rowan Vale",
  "Саша Лис",
  "Morgan Reed",
  "Alex Linden",
].entries()) {
  const dir = "C00" + (i + 1);
  for (const folder of ["Sessions", "Targets", "Attachments"])
    await mkdir(root + "/Clients/" + dir + "/" + folder, { recursive: true });
  const common = "client_id: " + crypto.randomUUID();
  await note(
    dir + "/Profile",
    common +
      "\ntype: therapy-client\nstatus: " +
      (i === 3 ? "archived" : "active") +
      '\nbirth_date: "' +
      ["1990-03-15", "1981-11-20", "1996-06-04", "1974-09-11"][i] +
      '"' +
      '\ncreated_at: "2026-10-01"\nlabel: ' +
      label,
    "# Presenting concerns\n\nFictional training record.\n\n## Goals\n\nPractise presenting a project to a small group.",
  );
  const targets = [];
  for (const [k, title] of ["The rehearsal", "Walking on stage"].entries()) {
    const id = crypto.randomUUID();
    targets.push(
      "  - target_id: " +
        id +
        '\n    target: "[[Clients/' +
        dir +
        "/Targets/T00" +
        (k + 1) +
        ']]"',
    );
    await note(
      dir + "/Targets/T00" + (k + 1),
      common +
        "\ntype: therapy-target\ntarget_id: " +
        id +
        "\nstatus: " +
        (k ? "identified" : "in progress") +
        "\nlabel: " +
        title,
      "## Target description\n\n" + title + " · fictional example",
    );
  }
  for (const [j, date] of [
    "2026-10-09",
    "2026-10-23",
    "2026-11-06",
    "2026-11-20",
    "2026-12-04",
    "2026-12-18",
  ]
    .slice(0, 6 - i)
    .entries()) {
    const title = [
      "First meeting",
      "Setting goals",
      "The presentation",
      "Practice session",
      "Rehearsal",
      "Reviewing progress",
    ][j];
    const obs =
      j === 5
        ? "\nobservations:\n" +
          targets[0] +
          "\n    stage: initial\n    image: Stepping onto the empty stage\n    nc: I will fail\n    pc: I can cope\n    voc: 3\n    emotions: Fear\n    sud: 4\n    body: Tight chest\n" +
          targets[1] +
          "\n" +
          targets[0] +
          "\n    stage: final\n    sud: 2\n    voc: 5"
        : j === 4
          ? "\nobservations:\n" + targets[0] + "\n    sud: 6"
          : "";
    await note(
      dir + "/Sessions/" + date,
      common +
        "\ntype: therapy-session\nsession_id: " +
        crypto.randomUUID() +
        '\ndate: "' +
        date +
        '"\nlabel: ' +
        title +
        '\nprofile: "[[Clients/' +
        dir +
        '/Profile]]"' +
        obs,
      "## Session focus\n\n" +
        (j === 5
          ? "Rowan described the first few minutes of a rehearsal, from stepping onto the stage to finding a familiar face in the audience."
          : "Fictional example for testing the session book. " + title + ".") +
        "\n\n## Work and interventions\n\nReviewed the presentation and the moments that stood out during practice.\n\n## Client response\n\nThe opening felt easier with a smaller audience.\n\n## Next steps\n\nReturn to the rehearsal notes after the next presentation.",
    );
  }
}

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { componentRoot, readComponent, root, runSdk, semanticTargets, validateSolution, walk } from "../deploy/validate-solution.mjs";
import { buildCard, evaluateWorkflow } from "./workflow-expression.mjs";
import { bodyFromDoc, docFrom, docFromText, serializeFormat } from "../code-app/src/lib/cardContent.ts";

const cardTopic = readComponent("vm_Adopta.topic.DimmiDiPiu");
const chatTopic = readComponent("vm_Adopta.topic.ApprofondisciComunicazione");
const resolver = readComponent("vm_Adopta.topic.RisolviComunicazione");
const explanation = readComponent("vm_Adopta.topic.SpiegaComunicazione");
const lookup = readComponent("vm_Adopta.action.ResolveCommunication");
const action = (topic, id) => walk(topic).find((node) => node.id === id);
const idA = "12345678-1234-1234-1234-123456789abc";
const idB = "87654321-4321-4321-4321-cba987654321";
const baseGlobal = {
  UserLanguage: "it",
  CommunicationSelectedId: "",
  CommunicationLookupMode: "id",
  CommunicationLookupId: idA,
  CommunicationLookupTitle: "",
  CommunicationLookupLink: "",
  CommunicationLookupMatchLink: false,
  CommunicationLookupPage: 1,
};
const baseSystem = { User: { IsLoggedIn: true, PrincipalName: "person@example.test" }, Activity: { Text: "" } };
const cases = [];
function evaluate(name, expression, variables, check) {
  cases.push({ name, expression, variables, check });
}
function cardCase(name, text, expected) {
  const steps = cardTopic.beginDialog.actions.filter((node) => node.kind === "SetVariable");
  const topic = {};
  const variables = { Global: baseGlobal, System: { ...baseSystem, Activity: { Text: text } }, Topic: topic };
  for (const step of steps) {
    cases.push({
      name: `${name}/${step.id}`,
      expression: step.value,
      variables: structuredClone(variables),
      populate: step.variable.split(".")[1],
      sequence: name,
    });
  }
  cases.push({
    name,
    expression: action(cardTopic, "validCard").condition,
    variables: structuredClone(variables),
    sequence: name,
    check: (value) => assert.equal(value, expected, name),
  });
  if (expected) {
    const binding = action(cardTopic, "resolveCard").input.binding;
    cases.push({
      name: `${name}/resolver inputs`,
      expression: `={${Object.entries(binding).map(([key, value]) => `${key}: ${value.slice(1)}`).join(", ")}}`,
      variables: structuredClone(variables),
      sequence: name,
      check: (value) => {
        const versioned = text.startsWith("Adopta.Communication.v2|");
        assert.equal(value.Mode, versioned ? "id" : "title");
        assert.equal(Object.hasOwn(value, "English"), false);
        assert.equal(value.MatchLink, !versioned);
        assert.equal(value.ConfirmLatest, false);
        if (versioned) assert.equal(value.CommunicationId, text.split("|")[2]);
        else {
          assert.equal(value.Title, "Excel");
          assert.equal(value.Link, text.includes("https://") ? "https://learn.microsoft.com/excel" : "");
        }
      },
    });
  }
}

test("solution JSON, XML, YAML, references and Microsoft SDK authoring syntax are valid", () => {
  const counts = validateSolution();
  assert.ok(counts.yaml >= 45);
  assert.ok(counts.xml >= 140);
});

test("new scheduled cards carry stable references and preserve localized labels and Ignore", () => {
  const flow = JSON.parse(fs.readFileSync(path.join(root, "src", "Workflows",
    "AdoptaScheduleCommunication-046919BC-1AE2-40FE-A68F-51000EBCC08E.json"), "utf8"));
  const nodes = walk(flow);
  const find = (name) => nodes.find((node) => Object.hasOwn(node, name))?.[name];
  for (const language of ["it", "en", null, " EN "]) {
    const record = {
      vm_adoptacommunicationid: idA,
      vm_title: 'Excel «test»: & <details> "quoted"',
      vm_body: "A message\nwith details",
      vm_link: null,
      vm_cardmessage: "Closing text",
      vm_language: language,
    };
    const context = { body: { Get_communication: record }, outputs: {} };
    const card = buildCard(find, context);
    const buttons = card.body.find((item) => item.type === "ActionSet").actions;
    const english = false;
    assert.equal(card.body[0].text, record.vm_title);
    assert.equal(card.body[1].text, record.vm_body);
    assert.equal(card.body.at(-1).text, record.vm_cardmessage);
    assert.equal(buttons[0].title, english ? "Tell me more" : "Dimmi di più");
    assert.equal(buttons[0].data.msteams.displayText, buttons[0].title);
    assert.equal(buttons[0].data.msteams.text, `Adopta.Communication.v2|${english ? "en" : "it"}|${idA}`);
    assert.equal(buttons[1].title, english ? "Ignore" : "Ignora");
    assert.ok(buttons[1].data.msteams.text.includes(record.vm_title));
    assert.deepEqual(find("Build_card").runAfter, { Card_blocks: ["Succeeded"] });
    context.outputs.Build_card = card;
    assert.equal(evaluateWorkflow(find("Check_card_size").expression, context), true);
    record.vm_body = "x".repeat(30000);
    buildCard(find, context);
    assert.equal(evaluateWorkflow(find("Check_card_size").expression, context), false);
  }
});

test("formatted text and image reach the card in both editions; stale formatting is dropped", () => {
  const text = (value, ...marks) => ({ type: "text", text: value, marks: marks.map((type) => ({ type })) });
  const paragraph = (...content) => ({ type: "paragraph", content });
  const doc = {
    type: "doc",
    content: [
      { type: "heading", content: [text("News")] },
      paragraph(text("Same")),
      paragraph(text("Same")),
      paragraph(),
      paragraph(text("Try "), text("Copilot ", "bold"), {
        type: "text", text: "here", marks: [{ type: "link", attrs: { href: "https://example.test/a_(b)" } }],
      }),
      { type: "bulletList", content: ["one", "two"].map((value) => ({ type: "listItem", content: [paragraph(text(value))] })) },
    ],
  };
  const format = serializeFormat(doc);
  const body = bodyFromDoc(doc);
  assert.equal(body, "News\nSame\nSame\n\nTry Copilot here (https://example.test/a_(b))\n- one\n- two");
  assert.equal(serializeFormat(docFromText("plain\ntext")), "");
  assert.deepEqual(docFrom(body, format), doc);

  for (const edition of ["src", "src-en"]) {
    const folder = path.join(root, edition, "Workflows");
    const file = fs.readdirSync(folder).find((name) => /ScheduleCommunication-.+\.json$/.test(name));
    const nodes = walk(JSON.parse(fs.readFileSync(path.join(folder, file), "utf8")));
    const find = (name) => nodes.find((node) => Object.hasOwn(node, name))?.[name];
    const record = {
      vm_adoptacommunicationid: idA, vm_adoptaencommunicationid: idA, vm_title: "Title",
      vm_body: body.replaceAll("\n", "\r\n"), vm_cardblocks: format,
      vm_cardimage: "https://example.test/image.png", vm_cardimagealt: "Alt",
    };
    const context = { body: { Get_communication: record }, outputs: {} };
    const card = buildCard(find, context).body;
    assert.deepEqual(card[1], { type: "Image", size: "Stretch", url: record.vm_cardimage, altText: "Alt" });
    const blocks = card.slice(2, card.findIndex((item) => item.type === "ActionSet"));
    assert.deepEqual(blocks.map((block) => block.text), [
      "News", "Same", "Same", "Try **Copilot** [here](https://example.test/a_%28b%29)", "- one\r- two",
    ]);
    assert.deepEqual([blocks[0].size, blocks[0].weight, blocks[3].spacing], ["Medium", "Bolder", "Large"]);

    record.vm_body = "Edited elsewhere";
    delete record.vm_cardimage;
    const plain = buildCard(find, context).body;
    assert.equal(plain[1].text, "Edited elsewhere");
    assert.equal(plain[2].type, "ActionSet");
  }
});

test("card branding is optional, while the communication image can move after the description", () => {
  for (const edition of ["src", "src-en"]) {
    const folder = path.join(root, edition, "Workflows");
    const file = fs.readdirSync(folder).find((name) => /ScheduleCommunication-.+\.json$/.test(name));
    const nodes = walk(JSON.parse(fs.readFileSync(path.join(folder, file), "utf8")));
    const find = (name) => nodes.find((node) => Object.hasOwn(node, name))?.[name];
    const record = {
      vm_title: "Title",
      vm_body: "Description",
      vm_cardblocks: "",
      vm_cardbrandingimage: "data:image/jpeg;base64,bG9nbw==",
      vm_cardbrandingtype: "banner",
      vm_showbranding: true,
      vm_cardimage: "https://example.test/communication.png",
      vm_cardimagealt: "Communication image",
      vm_cardimageposition: "after",
    };
    const context = { body: { Get_communication: record }, outputs: {} };
    const visible = buildCard(find, context).body;
    assert.deepEqual(visible[0], {
      type: "Image", url: record.vm_cardbrandingimage, size: "Stretch",
      altText: edition === "src" ? "Logo o banner del cliente" : "Customer logo or banner",
    });
    assert.equal(visible[1].text, "Title");
    assert.equal(visible[2].text, "Description");
    assert.deepEqual(visible[3], {
      type: "Image", size: "Stretch", url: record.vm_cardimage, altText: "Communication image",
    });
    assert.equal(visible[4].type, "ActionSet");

    record.vm_showbranding = false;
    record.vm_cardimageposition = "before";
    const hidden = buildCard(find, context).body;
    assert.equal(hidden[0].text, "Title");
    assert.equal(hidden[1].type, "Image");
    assert.equal(hidden[2].text, "Description");
    assert.equal(hidden.some((item) => item.url === record.vm_cardbrandingimage), false);

    const validateDraft = find("Validate_draft");
    const draft = {
      ...record,
      vm_communicationstatus: 100000000,
      vm_scheduledat: "2030-01-01T10:00:00Z",
      vm_link: "",
      vm_cardimage: "",
      vm_cardmessage: "",
      vm_cardbrandingimage: "http://example.test/logo.png",
      vm_showbranding: true,
    };
    const validationContext = {
      now: "2029-12-31T10:00:00Z",
      body: { Get_communication: draft, List_audiences: { value: [{}] } },
    };
    assert.equal(evaluateWorkflow(validateDraft.expression, validationContext), false);
    assert.equal(evaluateWorkflow(validateDraft.expression, {
      ...validationContext,
      body: { ...validationContext.body, Get_communication: { ...draft, vm_showbranding: false } },
    }), true);
  }
});

test("only the creator can reopen a cancelled communication that was never processed", () => {
  for (const edition of ["src", "src-en"]) {
    const folder = path.join(root, edition, "Workflows");
    const file = fs.readdirSync(folder).find((name) => /ManageCommunication-.+\.json$/.test(name));
    const definition = JSON.parse(fs.readFileSync(path.join(folder, file), "utf8")).properties.definition;
    const creator = definition.actions.Try_manage.actions.Reopen_requested.actions.Reopen_caller_is_creator;
    const safe = creator.actions.Reopen_safe;
    const target = { vm_communicationstatus: 100000006, vm_lasterror: "Pianificazione annullata dall'app." };
    const context = {
      triggerOutputs: { headers: { "x-ms-user-id": idA } },
      body: {
        Get_reopen_creator: { azureactivedirectoryobjectid: idA },
        Get_reopen_target: target,
        Find_reopen_claim: { value: [{}] },
        Reopen_deliveries: { value: [] },
      },
    };
    assert.equal(evaluateWorkflow(creator.expression, context), true);
    assert.equal(evaluateWorkflow(creator.expression, { ...context, triggerOutputs: { headers: { "x-ms-user-id": idB } } }), false);
    assert.equal(evaluateWorkflow(safe.expression, context), true);
    for (const [name, value] of [["vm_startedat", "2030-01-01T00:00:00Z"], ["vm_sentcount", 1], ["vm_communicationstatus", 100000001]]) {
      const changed = { ...context, body: { ...context.body, Get_reopen_target: { ...target, [name]: value } } };
      assert.equal(evaluateWorkflow(safe.expression, changed), false, name);
    }
    for (const changed of [{ Find_reopen_claim: { value: [] } }, { Reopen_deliveries: { value: [{}] } }]) {
      assert.equal(evaluateWorkflow(safe.expression, { ...context, body: { ...context.body, ...changed } }), false);
    }
    assert.deepEqual(safe.actions.Release_reopen_claim.runAfter, { Reopen_communication: ["Succeeded"] });
    assert.equal(safe.actions.Reopen_communication.inputs.parameters["item/vm_communicationstatus"], 100000000);
  }
});

test("card and chat converge on one resolver and one explanation, including missing sources", () => {
  assert.equal(action(cardTopic, "resolveCard").dialog, "vm_Adopta.topic.RisolviComunicazione");
  assert.equal(action(chatTopic, "resolveChat").dialog, "vm_Adopta.topic.RisolviComunicazione");
  assert.equal(action(resolver, "explain").dialog, "vm_Adopta.topic.SpiegaComunicazione");
  assert.equal(walk(explanation).filter((node) => node.kind === "SendActivity").length, 1);
  assert.equal(walk(explanation).filter((node) => node.kind === "SearchAndSummarizeContent").length, 1);
  assert.equal(action(explanation, "searchCommunication").autoSend, false);
  assert.equal(action(explanation, "searchCommunication").applyModelKnowledgeSetting, false);
  assert.equal(lookup.triggerCondition, false);
  assert.equal(cardTopic.beginDialog.actions.at(-1).kind, "CancelAllDialogs");
  assert.equal(chatTopic.beginDialog.actions.at(-1).kind, "CancelAllDialogs");
});

test("rescheduling rejects non-creators, started sends, existing deliveries and elapsed times", () => {
  for (const edition of ["src", "src-en"]) {
    const folder = path.join(root, edition, "Workflows");
    const file = fs.readdirSync(folder).find((name) => /ManageCommunication-.+\.json$/.test(name));
    const definition = JSON.parse(fs.readFileSync(path.join(folder, file), "utf8")).properties.definition;
    const check = definition.actions.Try_manage.actions.Reschedule_requested.actions
      .Reschedule_has_date.actions.Reschedule_caller_is_creator;
    const locked = check.actions.Reschedule_target_is_scheduled.actions;
    const eligible = locked.Try_reschedule_locked.actions.Reschedule_still_eligible;
    const evaluate = (condition, context) => evaluateWorkflow(condition.expression, context);
    const body = {
      Get_reschedule_creator: { azureactivedirectoryobjectid: idA },
      Get_reschedule_locked: { vm_communicationstatus: 100000001 },
      Reschedule_deliveries: { value: [] },
    };
    const context = {
      now: "2030-01-01T10:00:00Z",
      triggerBody: { text_2: "2030-01-01T11:00:00Z" },
      triggerOutputs: { headers: { "x-ms-user-id": idA } },
      body,
    };
    assert.equal(evaluate(check, context), true);
    assert.equal(evaluate(check, { ...context, triggerOutputs: { headers: { "x-ms-user-id": idB } } }), false);
    assert.equal(evaluate(check, { ...context, triggerOutputs: {} }), false);
    assert.equal(evaluate(eligible, context), true);
    assert.equal(evaluate(eligible, { ...context, now: context.triggerBody.text_2 }), false);
    body.Get_reschedule_locked.vm_startedat = context.now;
    assert.equal(evaluate(eligible, context), false);
    delete body.Get_reschedule_locked.vm_startedat;
    body.Reschedule_deliveries.value = [{}];
    assert.equal(evaluate(eligible, context), false);
    assert.deepEqual(Object.keys(eligible.actions.Apply_scheduled_change.else.actions.Update_scheduled_time.inputs.parameters)
      .filter((name) => name.startsWith("item/")).sort(), ["item/vm_scheduledat", "item/vm_timezone"]);
    assert.deepEqual(locked.Release_reschedule_claim.runAfter.Try_reschedule_locked, ["Succeeded", "Failed", "TimedOut"]);
  }
});

test("editing a scheduled communication pauses only that record and requires a fresh schedule", () => {
  for (const edition of ["src", "src-en"]) {
    const folder = path.join(root, edition, "Workflows");
    const workflow = (prefix) => {
      const file = fs.readdirSync(folder).find((name) => name.includes(`${prefix}Communication-`));
      return JSON.parse(fs.readFileSync(path.join(folder, file), "utf8")).properties.definition.actions;
    };
    const request = workflow("Manage").Try_manage.actions.Reschedule_requested;
    const input = request.actions.Reschedule_has_date;
    const creator = input.actions.Reschedule_caller_is_creator;
    const locked = creator.actions.Reschedule_target_is_scheduled.actions;
    const eligible = locked.Try_reschedule_locked.actions.Reschedule_still_eligible;
    const change = eligible.actions.Apply_scheduled_change;
    const record = {
      vm_communicationstatus: 100000001, vm_scheduledat: "2030-01-01T10:00:00Z",
      vm_cardjson: '{"old":true}', vm_title: "Updated title", vm_body: "Updated body",
    };
    const ctx = {
      now: "2030-01-01T10:00:00Z",
      triggerBody: { text_1: "pause", text: idA },
      triggerOutputs: { headers: { "x-ms-user-id": idA } },
      body: {
        Get_reschedule_creator: { azureactivedirectoryobjectid: idA },
        Get_reschedule_locked: record,
        Reschedule_deliveries: { value: [] },
      },
    };
    for (const condition of [request, input, creator, eligible, change]) {
      assert.equal(evaluateWorkflow(condition.expression, ctx), true);
    }
    assert.equal(evaluateWorkflow(creator.expression, { ...ctx, triggerOutputs: { headers: { "x-ms-user-id": idB } } }), false);
    for (const update of [{ vm_startedat: ctx.now }, { vm_recipientcount: 1 }, { vm_communicationstatus: 100000002 }]) {
      assert.equal(evaluateWorkflow(eligible.expression, {
        ...ctx, body: { ...ctx.body, Get_reschedule_locked: { ...record, ...update } },
      }), false);
    }
    assert.equal(evaluateWorkflow(eligible.expression, {
      ...ctx, body: { ...ctx.body, Reschedule_deliveries: { value: [{}] } },
    }), false);
    assert.deepEqual(locked.Try_reschedule_locked.runAfter, { Reschedule_claim_owned: ["Succeeded"] });
    const update = change.actions.Pause_for_edit.inputs.parameters;
    assert.equal(evaluateWorkflow(update.recordId, ctx), idA);
    assert.deepEqual(Object.keys(update).filter((key) => key.startsWith("item/")).sort(),
      ["item/vm_cardjson", "item/vm_communicationstatus"]);
    assert.equal(update["item/vm_cardjson"], "");
    const paused = { ...record, vm_communicationstatus: update["item/vm_communicationstatus"], vm_cardjson: "" };
    const due = workflow("Deliver").Sending_enabled.actions.Claim_if_due.actions.Still_due;
    assert.equal(evaluateWorkflow(due.expression, { ...ctx, body: { Get_locked_scheduled: paused } }), false);
    const schedule = workflow("Schedule").Try_schedule.actions.Check_caller.actions.Validate_draft;
    const scheduleContext = { ...ctx, body: { Get_communication: paused, List_audiences: { value: [{}] } } };
    assert.equal(evaluateWorkflow(schedule.expression, scheduleContext), false);
    assert.equal(evaluateWorkflow(schedule.expression, { ...scheduleContext, now: "2030-01-01T09:00:00Z" }), true);
  }
});

test("delivery checks the schedule under the claim and releases it if the date moved", () => {
  for (const edition of ["src", "src-en"]) {
    const folder = path.join(root, edition, "Workflows");
    const file = fs.readdirSync(folder).find((name) => /DeliverCommunication-.+\.json$/.test(name));
    const definition = JSON.parse(fs.readFileSync(path.join(folder, file), "utf8")).properties.definition;
    const actions = definition.actions.Sending_enabled.actions;
    const claim = actions.Claim_if_due.actions;
    const record = { vm_communicationstatus: 100000001, vm_scheduledat: "2030-01-01T10:00:00Z", vm_cardjson: "{}" };
    const context = {
      now: "2030-01-01T10:00:00Z",
      body: { Get_scheduled: record, Get_locked_scheduled: { ...record, vm_scheduledat: "2030-01-01T11:00:00Z" } },
    };
    assert.equal(evaluateWorkflow(actions.Claim_if_due.expression, context), true);
    assert.equal(evaluateWorkflow(claim.Still_due.expression, context), false);
    context.now = "2030-01-01T11:00:00Z";
    assert.equal(evaluateWorkflow(claim.Still_due.expression, context), true);
    assert.deepEqual(claim.Get_locked_scheduled.runAfter, { Claim_communication: ["Succeeded"] });
    assert.equal(claim.Still_due.else.actions.Release_not_due_claim.inputs.host.operationId, "DeleteRecord");
    assert.deepEqual(actions.Scheduled_and_due.runAfter, { Claim_if_due: ["Succeeded"] });
  }
});

function resolverTypeChecks(outputSchema) {
  const topicProperties = {
    ...resolver.inputType.properties,
    Rows: outputSchema.properties.value,
    CandidateId: { type: "String" },
  };
  const schema = {
    kind: "Record",
    properties: {
      Topic: { kind: "Record", properties: topicProperties },
      Global: { kind: "Record", properties: { CommunicationLookupPage: { type: "Number" } } },
    },
  };
  const checks = walk(resolver).flatMap((node) => {
    const expressions = [
      node.value, node.condition,
      typeof node.prompt === "string" && node.prompt.startsWith("{") ? `=${node.prompt.slice(1, -1)}` : null,
    ];
    return expressions.filter((expression) => typeof expression === "string" && expression.includes("Topic.Rows"))
      .map((expression) => ({ name: `resolver/${node.id}`, expression, schema }));
  });
  return checks;
}

test("resolver formulas bind to declared connector columns, not inferred mock data", () => {
  const checks = resolverTypeChecks(lookup.action.dynamicOutputSchema);
  assert.ok(checks.length >= 10);
  const results = runSdk({ typeChecks: checks }).typeChecks;
  for (const result of results) {
    assert.equal(result.success, true, `${result.name}: ${result.errors.join("; ")}`);
  }
});

test("static checks reject the generic output schema that caused the authoring errors", () => {
  const genericSchema = structuredClone(lookup.action.dynamicOutputSchema);
  genericSchema.properties.value.type.properties = { dynamicProperties: { type: "Any" } };
  const results = runSdk({ typeChecks: resolverTypeChecks(genericSchema) }).typeChecks;
  const failures = results.filter((result) => !result.success);
  assert.ok(failures.length >= 8, JSON.stringify(results));
  assert.ok(failures.some((result) => result.errors.some((error) => error.includes("communicationid"))));
});

test("final explanation card type-checks against declared communication field types", () => {
  const columns = lookup.action.dynamicOutputSchema.properties.value.type.properties;
  const checks = [{
    name: "explanation/finalCard",
    expression: action(explanation, "finalCard").activity.attachments[0].cardContent,
    schema: {
      kind: "Record",
      properties: {
        Global: {
          kind: "Record",
          properties: {
            CommunicationSelectedTitle: columns.communicationtitle,
            CommunicationSelectedBody: columns.communicationbody,
            CommunicationSelectedLink: columns.communicationlink,
            CommunicationLastAnswer: { type: "String" },
          },
        },
        Topic: {
          kind: "Record",
          properties: { SafeLink: { type: "Boolean" }, Sources: { type: "String" } },
        },
      },
    },
  }];
  const [result] = runSdk({ typeChecks: checks }).typeChecks;
  assert.equal(result.success, true, result.errors.join("; "));
});

test("Microsoft authoring validation detects both original failures across components", (context) => {
  const lookupSource = fs.readFileSync(path.join(componentRoot, "vm_Adopta.action.ResolveCommunication", "data"), "utf8");
  const columnsStart = lookupSource.indexOf("            vm_adoptadeliveryid:");
  const columnsEnd = lookupSource.indexOf("\noutputMode:", columnsStart);
  assert.ok(columnsStart >= 0 && columnsEnd > columnsStart);
  const genericLookup = lookupSource.slice(0, columnsStart) +
    "            dynamicProperties:\n              order: 0\n              type: Any\n" +
    lookupSource.slice(columnsEnd);
  const explanationSource = fs.readFileSync(path.join(componentRoot, "vm_Adopta.topic.SpiegaComunicazione", "data"), "utf8");
  const originalExplanation = explanationSource.replace(
    'FirstN(Table({type: "Action.OpenUrl", title: "", url: ""}), 0)',
    'Filter(Table({type: "Action.OpenUrl", title: "", url: ""}), false)',
  );
  assert.notEqual(originalExplanation, explanationSource);
  const result = runSdk({
    semanticRoot: componentRoot,
    semanticTargets,
    semanticOverrides: {
      "vm_Adopta.action.ResolveCommunication": genericLookup,
      "vm_Adopta.topic.SpiegaComunicazione": originalExplanation,
    },
  });
  const resolverErrors = result.semanticErrors.filter((error) => error.component === semanticTargets[0]);
  const explanationErrors = result.semanticErrors.filter((error) => error.component === semanticTargets[1]);
  assert.ok(resolverErrors.length >= 10, JSON.stringify(result.semanticErrors));
  assert.ok(explanationErrors.some((error) => error.message.includes("predicate is a literal value")));
  context.diagnostic(`Original schema: ${resolverErrors.length} resolver diagnostics, ${explanationErrors.length} explanation diagnostics; corrected source: zero.`);
});

cardCase("new Italian card", `Adopta.Communication.v2|it|${idA}`, true);
cardCase("new English card", `Adopta.Communication.v2|en|${idB}`, true);
cardCase("bad GUID", "Adopta.Communication.v2|it|not-a-guid", false);
cardCase("extra payload", `Adopta.Communication.v2|it|${idA}|injected`, false);
cardCase("missing payload", "Adopta.Communication.v2|", false);
cardCase("unsupported card language", `Adopta.Communication.v2|fr|${idA}`, false);
cardCase("legacy Italian link", "Dimmi di più sulla comunicazione «Excel»: https://learn.microsoft.com/excel", true);
cardCase("legacy English no link", "Tell me more about the communication «Excel»", true);
cardCase("legacy empty title", "Dimmi di più sulla comunicazione «»", false);

const fetchExpression = lookup.inputs.find((input) => input.propertyName === "fetchXml").value;
for (const mode of ["id", "title", "latest", "injected"]) {
  evaluate(`authenticated query/${mode}`, fetchExpression, {
    System: baseSystem, Global: { ...baseGlobal, CommunicationLookupMode: mode,
      CommunicationLookupTitle: "Excel", CommunicationLookupLink: "https://learn.microsoft.com/excel",
      CommunicationLookupMatchLink: true },
  }, (query) => {
    assert.ok(query.includes("attribute='vm_recipientupn' operator='eq' value='person@example.test'"));
    assert.ok(query.includes("attribute='vm_deliverystatus' operator='eq' value='100000002'"));
    if (mode === "id") assert.ok(query.includes(`attribute='vm_adoptacommunicationid' operator='eq' value='${idA}'`));
    if (mode === "title") assert.ok(query.includes("attribute='vm_title' operator='eq' value='Excel'"));
    if (mode === "title") assert.ok(query.startsWith("<fetch count='10' page='1'>"));
    if (mode === "latest") assert.ok(query.startsWith("<fetch top='1'>"));
    if (mode === "injected") assert.ok(query.includes("attribute='vm_adoptacommunicationid' operator='null'"));
  });
}
evaluate("no authenticated identity returns no data", fetchExpression, {
  System: { ...baseSystem, User: { IsLoggedIn: false, PrincipalName: "" } }, Global: baseGlobal,
}, (query) => assert.ok(query.includes("attribute='vm_adoptadeliveryid' operator='null'")));
evaluate("GUID query injection fails closed", fetchExpression, {
  System: baseSystem, Global: { ...baseGlobal, CommunicationLookupId: `${idA}'/><filter/>` },
}, (query) => {
  assert.ok(query.includes("attribute='vm_adoptacommunicationid' operator='null'"));
  assert.ok(!query.includes("<filter/>"));
});
evaluate("all XML metacharacters are escaped", fetchExpression, {
  System: { ...baseSystem, User: { IsLoggedIn: true, PrincipalName: 'a&<b>\'"@example.test' } },
  Global: { ...baseGlobal, CommunicationLookupMode: "title", CommunicationLookupTitle: 'A & <B> "\'',
    CommunicationLookupLink: "https://example.test/?x=1&y='", CommunicationLookupMatchLink: true },
}, (query) => {
  assert.ok(query.includes("a&amp;&lt;b&gt;&apos;&quot;@example.test"));
  assert.ok(query.includes("A &amp; &lt;B&gt; &quot;&apos;"));
  assert.ok(query.includes("?x=1&amp;y=&apos;"));
});
evaluate("legacy card without link matches empty archive URL", fetchExpression, {
  System: baseSystem, Global: { ...baseGlobal, CommunicationLookupMode: "title",
    CommunicationLookupTitle: "Excel", CommunicationLookupMatchLink: true },
}, (query) => assert.ok(query.includes("<condition attribute='vm_link' operator='null'/>")));

for (const [selection, title, priorId, expected] of [
  ["latest", "", idA, "latest"],
  ["selected", "", idA, "id"],
  ["unspecified", "", idA, "id"],
  ["unspecified", "", "", "latest"],
  ["title", "Excel", idA, "title"],
  ["title", "", idA, "title"],
  ["unspecified", "Different title", idA, "title"],
]) {
  evaluate(`chat selection/${selection}/${title}/${priorId}`, action(chatTopic, "selectionMode").value, {
    Topic: { Selection: selection, Title: title },
    Global: { ...baseGlobal, CommunicationSelectedId: priorId },
  }, (value) => assert.equal(value, expected));
}
for (const [link, expected] of [
  ["https://learn.microsoft.com/excel", true], ["HTTPS://learn.microsoft.com/excel", true],
  ["http://example.test", false], ["javascript:alert(1)", false], ["https://example.test/ bad", false],
  ["javascript:https://example.test", false], ["", false],
]) {
  evaluate(`open link/${link}`, action(explanation, "safeLink").value, {
    Global: { CommunicationSelectedLink: link },
  }, (value) => assert.equal(value, expected));
}

const row = { communicationid: idA, communicationtitle: "Excel", communicationbody: "Original text",
  communicationlink: "https://learn.microsoft.com/excel", vm_sentat: "2026-11-06T12:00:00Z" };
for (const [name, rows, expected] of [
  ["selected original", [row], true],
  ["never substitute another communication", [{ ...row, communicationid: idB }], false],
  ["not silently select among duplicates", [row, { ...row, communicationid: idB }], false],
]) {
  evaluate(name, action(resolver, "selectedRow").condition, {
    Topic: { Rows: rows, CandidateId: idA },
  }, (value) => assert.equal(value, expected, name));
}
evaluate("ambiguous legacy choices retain IDs and UTC dates", action(resolver, "choices").value, {
  Topic: { Rows: [row, { ...row, communicationid: idB }] },
}, (value) => {
  assert.equal(value.length, 2);
  assert.equal(value[0].CommunicationId, idA);
  assert.equal(value[1].CommunicationId, idB);
  assert.ok(value.every((choice) => choice.DisplayName.includes("UTC")));
});
evaluate("full pages offer navigation rather than discarding older matches", action(resolver, "pageIsFull").condition, {
  Topic: { Rows: Array.from({ length: 10 }, () => row) },
}, (value) => assert.equal(value, true));
evaluate("legacy lookup can reach subsequent pages", fetchExpression, {
  System: baseSystem, Global: { ...baseGlobal, CommunicationLookupMode: "title",
    CommunicationLookupTitle: "Excel", CommunicationLookupPage: 2 },
}, (query) => assert.ok(query.startsWith("<fetch count='10' page='2'>")));
evaluate("single result on a subsequent page still requires a choice", action(resolver, "multipleRows").condition, {
  Topic: { Rows: [row] }, Global: { CommunicationLookupPage: 2 },
}, (value) => assert.equal(value, true));

for (const safeLink of [true, false]) {
  const cardExpression = action(explanation, "finalCard").activity.attachments[0].cardContent;
  evaluate(`final card/${safeLink}`, cardExpression, {
    Global: { CommunicationEnglish: true, CommunicationSelectedTitle: 'Excel "quoted"',
      CommunicationLastAnswer: "Verified explanation", CommunicationSelectedBody: "Original body",
      CommunicationSelectedLink: safeLink ? " https://learn.microsoft.com/excel " : "" },
    Topic: { SafeLink: safeLink, Sources: safeLink ? "1. Microsoft Learn" : "" },
  }, (card) => {
    assert.equal(card.type, "AdaptiveCard");
    assert.equal(card.body[0].text, 'Excel "quoted"');
    assert.equal(card.body[1].text, "Verified explanation");
    assert.equal(card.actions.length, safeLink ? 1 : 0);
    if (safeLink) assert.equal(card.actions[0].url, "https://learn.microsoft.com/excel");
    else assert.equal(card.body.find((item) => item.text === "Original body").isVisible, true);
  });
}
const citation = { Id: "1", Name: "Microsoft Learn", Url: "https://learn.microsoft.com/excel" };
evaluate("answer requires retrieved citations", action(explanation, "hasVerifiedAnswer").value, {
  Topic: { Answer: { Text: { Content: "Verified", CitationSources: [citation] } } },
}, (value) => assert.equal(value, true));
evaluate("uncited generated content is not verified",
  `=With({Topic: {Answer: {Text: {Content: "Generated but uncited", CitationSources: Filter(Table({Id: "1", Name: "Learn", Url: "https://learn.microsoft.com"}), false)}}}}, ${action(explanation, "hasVerifiedAnswer").value.slice(1)})`,
  {}, (value) => assert.equal(value, false));
evaluate("insufficient evidence is explicit", action(explanation, "answerText").value, {
  Topic: { HasAnswer: false, Answer: { Text: { Content: "Unsupported content" } } },
  Global: { CommunicationEnglish: true },
}, (value) => {
  assert.ok(value.includes("Non ho trovato documentazione Microsoft sufficiente"));
  assert.ok(!value.includes("Unsupported content"));
});

test("Power Fx regression cases execute the actual authored formulas in the installed Microsoft engine", () => {
  const results = runSdk({ cases }).results;
  for (let index = 0; index < results.length; index++) {
    const result = results[index];
    assert.equal(result.success, true, `${result.name}: ${result.error}`);
    cases[index].check?.(result.value);
  }
});

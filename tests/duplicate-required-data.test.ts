import assert from "node:assert/strict";
import { test } from "node:test";
import { mockCmsBackend } from "../src/cms/mock-adapter";
import { createWorkspaceController } from "../src/workspace/controller";

Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: { setTimeout: globalThis.setTimeout.bind(globalThis) }
});

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

test("Duplicate creates an incomplete data-mode placeholder while Save and CSV import enforce required Code", async (t) => {
  const { data } = mockCmsBackend;
  const source = await data.createRecord("discount-codes", {
    code: `DUPLICATE-SOURCE-${Date.now()}`,
    discountType: "percentage",
    amount: 15
  });
  const controller = createWorkspaceController(mockCmsBackend);
  t.after(async () => {
    await data.deleteRecord("discount-codes", source.id);
    const copyId = controller.store.get().session.selectedId;
    if (copyId && copyId !== source.id) await data.deleteRecord("discount-codes", copyId);
  });

  controller.actions.collections.load();
  await wait(100);
  controller.actions.collections.select("discount-codes");
  controller.actions.list.load("discount-codes");
  await wait(350);
  controller.actions.session.select(source.id);
  controller.actions.session.load("discount-codes", source.id);
  await wait(350);
  await controller.actions.session.duplicate();

  const copyId = controller.store.get().session.selectedId!;
  assert.notEqual(copyId, source.id);
  const copy = await data.getRecord("discount-codes", copyId);
  assert.equal(copy.values.code, "", "Duplicate clears the required unique identifier for later editing");
  assert.equal(copy.values.discountType, "percentage");
  await assert.rejects(data.saveRecord("discount-codes", copy), /Code is required/);
  await assert.rejects(data.importRecords("discount-codes", [{ code: "", discountType: "percentage" }]), /Code is required/);
});

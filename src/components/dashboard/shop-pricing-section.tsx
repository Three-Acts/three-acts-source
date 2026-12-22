import { useState } from "react";
import { Button, FormField, Input, Select } from "../atoms";
import { Toggle } from "../atoms/editor";
import { ConfigForm, ConfigNote, SaveFailure } from "./config-section";
import { configField, useConfigSave, type ConfigSectionProps } from "./use-config-save";
import { chargesHiddenDelivery, countryName, countryOptions, currencyOptions, sameShopDraft, shopDraft, shopFromDraft, validateShop, type ShopDraft } from "./site-config-text";

const FIELDS = ["currency", "vat", "country", "domestic", "international", "freeOver"];

function freeOverCopy(value: string): string {
  if (!value.trim()) return "Optional. While this is empty, delivery is always charged.";
  return Number(value.replace(",", ".")) === 0 ? "Delivery is free on every order."
    : "Orders of this amount or more, including VAT, are delivered free.";
}

/** Currency, VAT and delivery fees. */
export function ShopPricingSection({ config, onSaved, ...props }: ConfigSectionProps) {
  const saved = shopDraft(config.shop);
  const [edited, setEdited] = useState<ShopDraft>();
  const draft = edited ?? saved;
  const dirty = !sameShopDraft(draft, saved);
  const hiddenFees = chargesHiddenDelivery(config.shop) && !draft.delivery;
  const form = useConfigSave(props, dirty, FIELDS);
  const provider = config.providers?.find(({ id }) => id === config.payments?.provider);
  const unsupported = provider && draft.currency && !provider.currencies.includes(draft.currency);
  const home = draft.country ? countryName(draft.country) : "your country";

  function edit(patch: Partial<ShopDraft>) {
    setEdited({ ...draft, ...patch });
    form.clear(...Object.keys(patch));
  }

  async function submit() {
    if (!dirty) return;
    const found = validateShop(draft);
    form.setErrors(found);
    if (Object.keys(found).length) return;
    const next = await form.run({ shop: shopFromDraft(draft, config.shop) });
    if (!next) return;
    // Turning delivery back on before leaving brings the amounts back.
    const { domestic, international, freeOver } = draft;
    setEdited(draft.delivery ? undefined : { ...shopDraft(next.shop), domestic, international, freeOver });
    onSaved("Shop pricing saved", "New carts and checkouts use it straight away.");
  }

  const amount = (key: "domestic" | "international" | "freeOver", label: string, description?: string) => (
    <FormField className={configField} description={description} error={form.errors[key]} label={label} required={key !== "freeOver"}>
      <Input
        disabled={form.busy}
        inputMode="decimal"
        leading={draft.currency ? <span className="shrink-0 text-cms-subtle">{draft.currency}</span> : undefined}
        onChange={(event) => edit({ [key]: event.target.value })}
        placeholder={key === "freeOver" ? "Always charge delivery" : undefined}
        required={key !== "freeOver"}
        value={draft[key]}
      />
    </FormField>
  );

  return (
    <ConfigForm label="Shop pricing" onSubmit={() => void submit()} title="Shop pricing">
      {config.source.shop === "environment" ? (
        <ConfigNote>These settings come from the API’s environment. Saving here replaces them for this site.</ConfigNote>
      ) : config.source.shop === "none" ? (
        <ConfigNote>Nothing is saved yet, so the shop uses the standard prices for digital products. Fill this in before you sell.</ConfigNote>
      ) : null}
      <FormField className={configField} description={unsupported ? `${provider.label} payments on this site don’t accept ${draft.currency}. Shoppers couldn’t pay.` : "Prices in the shop use this currency."} error={form.errors.currency} label="Currency" required>
        <Select compactPopup disabled={form.busy} onValueChange={(currency) => edit({ currency })} options={currencyOptions(draft.currency, config.providers)} value={draft.currency} />
      </FormField>
      <FormField className={configField} description="Enter 0 if you don’t charge VAT. Orders sent to another country aren’t charged VAT." error={form.errors.vat} label="VAT rate" required>
        <Input disabled={form.busy} inputMode="decimal" onChange={(event) => edit({ vat: event.target.value })} required trailing={<span className="shrink-0 text-cms-subtle">%</span>} value={draft.vat} />
      </FormField>
      <FormField className={configField} description="Turn off to add VAT at checkout instead." inline label="Prices already include VAT">
        <Toggle checked={draft.pricesIncludeVat} disabled={form.busy} onChange={(pricesIncludeVat) => edit({ pricesIncludeVat })} />
      </FormField>
      <FormField className={configField} description={draft.delivery ? "VAT and the local delivery fee apply here." : "VAT applies here."} error={form.errors.country} label="Your country" required>
        <Select compactPopup disabled={form.busy} onValueChange={(country) => edit({ country })} options={countryOptions(draft.country)} value={draft.country} />
      </FormField>
      <FormField className={configField} description="Checkout asks for a delivery address. Leave off for digital products." inline label="Orders are delivered">
        <Toggle checked={draft.delivery} disabled={form.busy} onChange={(delivery) => edit({ delivery, keepFees: false })} />
      </FormField>
      {draft.delivery ? (
        <>
          {amount("domestic", `Delivery fee in ${home}`, "Enter 0 for no fee.")}
          {amount("international", "Delivery fee to other countries", "Enter 0 for no fee.")}
          {amount("freeOver", "Free delivery from", freeOverCopy(draft.freeOver))}
        </>
      ) : hiddenFees ? (
        <div className="flex flex-col items-start gap-3">
          <ConfigNote>{draft.keepFees
            ? "This shop charges a delivery fee without asking for an address. Turn delivery on to ask for one and change the fee."
            : "The delivery fee stops when you save."}</ConfigNote>
          {draft.keepFees ? <Button disabled={form.busy} onClick={() => edit({ keepFees: false })}>Stop charging it</Button> : null}
        </div>
      ) : null}
      <SaveFailure busy={form.busy} failure={form.failure} onReload={() => void form.reload(() => setEdited(undefined))} />
      <div><Button disabled={!dirty || form.busy} type="submit" variant="primary">{form.busy ? "Saving…" : "Save shop pricing"}</Button></div>
    </ConfigForm>
  );
}

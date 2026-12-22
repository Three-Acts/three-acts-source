import { useState } from "react";
import { Button, FormField, Input, Select } from "../atoms";
import { Toggle } from "../atoms/editor";
import { ConfigForm, ConfigNote, SaveFailure } from "./config-section";
import { configField, useConfigSave, type ConfigSectionProps } from "./use-config-save";
import { countryName, countryOptions, currencyOptions, shopDraft, shopFromDraft, validateShop, type ShopDraft } from "./site-config-text";

const FIELDS = ["currency", "vat", "country", "domestic", "international", "freeOver"];

/** Currency, VAT and delivery fees. */
export function ShopPricingSection({ config, onReload, onSaved, ...props }: ConfigSectionProps) {
  const saved = shopDraft(config.shop);
  const [edited, setEdited] = useState<ShopDraft>();
  const draft = edited ?? saved;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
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
    if (!await form.run({ shop: shopFromDraft(draft, config.shop) })) return;
    setEdited(undefined);
    onSaved("Shop pricing saved", "New carts and checkouts use it straight away.");
  }

  const amount = (key: "domestic" | "international" | "freeOver", label: string, description?: string) => (
    <FormField className={configField} description={description} error={form.errors[key]} label={label} required>
      <Input
        disabled={form.busy}
        inputMode="decimal"
        leading={draft.currency ? <span className="shrink-0 text-cms-subtle">{draft.currency}</span> : undefined}
        onChange={(event) => edit({ [key]: event.target.value })}
        required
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
      <FormField className={configField} description="VAT and the local delivery fee apply here." error={form.errors.country} label="Your country" required>
        <Select compactPopup disabled={form.busy} onValueChange={(country) => edit({ country })} options={countryOptions(draft.country)} value={draft.country} />
      </FormField>
      <FormField className={configField} description="Checkout asks for a delivery address. Leave off for digital products." inline label="Orders are delivered">
        <Toggle checked={draft.delivery} disabled={form.busy} onChange={(delivery) => edit({ delivery })} />
      </FormField>
      {amount("domestic", `Delivery fee in ${home}`, "Added to every order. Enter 0 for no fee.")}
      {amount("international", "Delivery fee to other countries")}
      {amount("freeOver", "Free delivery from", "Orders of this amount or more, including VAT, are delivered free. 0 makes every order free.")}
      <SaveFailure failure={form.failure} onReload={onReload} />
      <div><Button disabled={!dirty || form.busy} type="submit" variant="primary">{form.busy ? "Saving…" : "Save shop pricing"}</Button></div>
    </ConfigForm>
  );
}

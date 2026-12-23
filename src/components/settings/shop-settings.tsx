import { FormField, Input, Select } from "../atoms";
import { Toggle } from "../atoms/editor";
import { EditorSection } from "../editor";
import { ConfigForm } from "./config-form";
import { amountProblem, countryOptions, currencyOptions, sameShopDraft, shopDraft, shopFromDraft, tidyShopDraft, validateShop, VAT_PROBLEM } from "./site-config-text";
import { useConfigForm, type ConfigPageProps } from "./use-config-form";

/** What the shop charges besides its prices: VAT and delivery. */
export function ShopSettings({ config, ...page }: ConfigPageProps) {
  const form = useConfigForm({
    ...page,
    changes: (draft) => ({ shop: shopFromDraft(draft, config.shop) }),
    fields: ["currency", "vat", "country", "domestic", "international", "freeOver"],
    name: "shop settings",
    same: sameShopDraft,
    saved: shopDraft(config.shop),
    // Turning delivery back on before leaving brings the amounts back.
    shown: ({ shop }, { delivery, domestic, freeOver, international }) => ({ ...shopDraft(shop), ...(delivery ? {} : { domestic, freeOver, international }) }),
    validate: validateShop
  });
  const { draft, edit, errors, setDraft } = form;
  const tidy = () => setDraft((current) => tidyShopDraft(current));

  const amount = (key: "domestic" | "international" | "freeOver", label: string, required = false) => (
    <FormField error={errors[key]} label={label} messages={{ valueMissing: amountProblem(draft.currency) }} required={required}>
      <Input inputMode="decimal" onBlur={tidy} onChange={(event) => edit({ [key]: event.target.value }, key)} required={required} value={draft[key]} />
    </FormField>
  );

  return (
    <ConfigForm form={form} stored={config.source.shop === "stored"} title="Shop">
      <EditorSection title="Prices">
        <FormField error={errors.currency} label="Currency" required>
          <Select compactPopup onValueChange={(currency) => { setDraft((current) => tidyShopDraft({ ...current, currency }, current.currency)); }} options={currencyOptions(draft.currency)} value={draft.currency} />
        </FormField>
        <FormField error={errors.vat} label="VAT rate" messages={{ valueMissing: VAT_PROBLEM }} required>
          <Input inputMode="decimal" onBlur={tidy} onChange={(event) => edit({ vat: event.target.value }, "vat")} required value={draft.vat} />
        </FormField>
        <FormField description="Turn off to add VAT at checkout." label="Prices include VAT">
          <Toggle checked={draft.pricesIncludeVat} onChange={(pricesIncludeVat) => edit({ pricesIncludeVat }, "pricesIncludeVat")} />
        </FormField>
        <FormField error={errors.country} label="Your country" required>
          <Select compactPopup onValueChange={(country) => edit({ country }, "country")} options={countryOptions(draft.country)} value={draft.country} />
        </FormField>
      </EditorSection>
      <EditorSection title="Delivery">
        <FormField description="Checkout asks for a delivery address." label="Deliver orders">
          <Toggle checked={draft.delivery} onChange={(delivery) => edit({ delivery }, "delivery")} />
        </FormField>
        {draft.delivery ? (
          <>
            {amount("domestic", "Local fee", true)}
            {amount("international", "Other countries fee", true)}
            {amount("freeOver", "Free delivery from")}
          </>
        ) : null}
      </EditorSection>
    </ConfigForm>
  );
}

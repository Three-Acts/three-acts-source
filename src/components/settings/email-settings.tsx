import { useCmsConnection } from "../../cms/backend-context";
import { FormField, Input } from "../atoms";
import { EditorSection } from "../editor";
import { ConfigForm } from "./config-form";
import { addressProblem, emailDraft, emailFromDraft, exampleAddress, validateEmail, type EmailDraft } from "./site-config-text";
import { useConfigForm, type ConfigPageProps } from "./use-config-form";

const sameEmail = (left: EmailDraft, right: EmailDraft) => JSON.stringify(left) === JSON.stringify(right);

/** Who the site's emails come from. They always go out through the agency's email account. */
export function EmailSettings({ config, ...page }: ConfigPageProps) {
  const example = exampleAddress(useCmsConnection().site?.siteUrl);
  const stored = config.source.email === "stored";
  const form = useConfigForm({
    ...page,
    changes: (draft) => ({ email: emailFromDraft(draft) }),
    fields: ["email.from", "email.replyTo"],
    name: "email settings",
    same: sameEmail,
    saved: emailDraft(stored ? config.email : null),
    shown: ({ email, source }) => emailDraft(source.email === "stored" ? email : null),
    validate: (draft) => validateEmail(draft, example)
  });
  const { draft, edit, errors } = form;
  // What the site uses while these are empty. The API leaves it out once the site has a sender of its own.
  const agency = stored ? undefined : emailDraft(config.email);
  const incomplete = { typeMismatch: addressProblem(example) };

  return (
    <ConfigForm form={form} stored={stored} title="Emails">
      <EditorSection title="Sender">
        <FormField
          description={config.source.email === "none" ? "No sender is set up yet, so this site can’t send emails." : "Leave empty to use the agency’s sender."}
          error={errors.name} label="Sender name"
        >
          <Input autoComplete="off" onChange={(event) => edit({ name: event.target.value }, "name")} placeholder={agency?.name} value={draft.name} />
        </FormField>
        <FormField description="The agency must verify your domain first." error={errors["email.from"]} label="Sender address" messages={incomplete}>
          <Input autoComplete="off" onChange={(event) => edit({ address: event.target.value }, "email.from")} placeholder={agency?.address} type="email" value={draft.address} />
        </FormField>
        <FormField error={errors["email.replyTo"]} label="Reply-to" messages={incomplete}>
          <Input autoComplete="off" onChange={(event) => edit({ replyTo: event.target.value }, "email.replyTo")} placeholder="Same as sender address" type="email" value={draft.replyTo} />
        </FormField>
      </EditorSection>
    </ConfigForm>
  );
}

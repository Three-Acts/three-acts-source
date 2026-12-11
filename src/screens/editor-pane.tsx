import { RecordEditor } from "../components/editor";

/**
 * The open record, composed from the editor's parts — or its loading/error
 * placeholder. Its own chunk: the table view never needs the field controls.
 */
export default function EditorPane({ hasRecord }: { hasRecord: boolean }) {
  if (!hasRecord) return <RecordEditor.Loading />;
  return (
    <RecordEditor.Root id="record-editor">
      <RecordEditor.Header>
        <RecordEditor.Heading>
          <RecordEditor.Back />
          <RecordEditor.Title />
        </RecordEditor.Heading>
        <RecordEditor.Actions>
          <RecordEditor.StatusLine>
            <RecordEditor.SaveState />
          </RecordEditor.StatusLine>
          <RecordEditor.Status />
          <RecordEditor.PublishActions />
          <RecordEditor.SaveButton />
        </RecordEditor.Actions>
      </RecordEditor.Header>
      <RecordEditor.IssueToasts />
      <RecordEditor.Content />
      <RecordEditor.Footer>
        <RecordEditor.Duplicate />
        <RecordEditor.Discard />
        <RecordEditor.Delete />
      </RecordEditor.Footer>
    </RecordEditor.Root>
  );
}

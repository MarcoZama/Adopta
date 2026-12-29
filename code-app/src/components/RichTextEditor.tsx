import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Button, Input, Popover, PopoverSurface, PopoverTrigger, Select, ToggleButton } from "@fluentui/react-components";
import {
  Link20Regular,
  TextBold20Regular,
  TextBulletList20Regular,
  TextItalic20Regular,
  TextNumberListLtr20Regular,
} from "@fluentui/react-icons";
import { useI18n } from "../i18n";
import { bodyFromDoc, docFrom, serializeFormat, type BlockStyle, type RichNode } from "../lib/cardContent";
import { HTTPS_LINK } from "../lib/format";

interface RichTextEditorProps {
  body: string;
  format: string;
  disabled: boolean;
  placeholder: string;
  label: string;
  onChange: (body: string, format: string) => void;
}

export function RichTextEditor({ body, format, disabled, placeholder, label, onChange }: RichTextEditorProps) {
  const { t } = useI18n();
  const [linkOpen, setLinkOpen] = useState(false);
  const [url, setUrl] = useState("");
  const change = useRef(onChange);
  change.current = onChange;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2] },
        code: false,
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        underline: false,
        trailingNode: false,
        link: {
          openOnClick: false,
          autolink: false,
          linkOnPaste: false,
          isAllowedUri: (value) => HTTPS_LINK.test(value),
        },
      }),
    ],
    content: docFrom(body, format),
    editable: !disabled,
    editorProps: {
      attributes: { class: "rich-text-input", role: "textbox", "aria-multiline": "true", "aria-label": label },
      // Plain text only: Teams cannot reproduce styles copied from Word or Outlook.
      handlePaste: (view, event) => {
        const text = event.clipboardData?.getData("text/plain");
        if (!text) return true;
        const lines = text.replace(/\r\n?/g, "\n").split("\n");
        const { schema } = view.state;
        let transaction = view.state.tr.deleteSelection();
        lines.forEach((line, index) => {
          if (index) transaction = transaction.split(transaction.selection.from);
          if (line) transaction = transaction.replaceSelectionWith(schema.text(line), true);
        });
        view.dispatch(transaction.scrollIntoView());
        return true;
      },
    },
    onUpdate: ({ editor: current }) => {
      const doc = current.getJSON() as RichNode;
      change.current(bodyFromDoc(doc), serializeFormat(doc));
    },
  });

  // Loads another communication; typing already matches the props and leaves the cursor alone.
  useEffect(() => {
    const doc = editor.getJSON() as RichNode;
    if (bodyFromDoc(doc) !== body.replace(/\r\n?/g, "\n") || serializeFormat(doc) !== format) {
      editor.commands.setContent(docFrom(body, format), { emitUpdate: false });
    }
  }, [editor, body, format]);

  useEffect(() => editor.setEditable(!disabled, false), [editor, disabled]);

  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      link: current.isActive("link"),
      bulletList: current.isActive("bulletList"),
      orderedList: current.isActive("orderedList"),
      style: (current.isActive("blockquote") ? "highlight" : current.isActive("heading") ? "heading" : "normal") as BlockStyle,
      empty: current.isEmpty,
      selection: !current.state.selection.empty,
    }),
  });

  const setStyle = (style: BlockStyle) => {
    const chain = editor.chain().focus().clearNodes();
    if (style === "heading") chain.setHeading({ level: 2 });
    else if (style === "highlight") chain.setBlockquote();
    chain.run();
  };

  const applyLink = () => {
    const href = url.trim();
    if (!HTTPS_LINK.test(href)) return;
    const chain = editor.chain().focus().extendMarkRange("link");
    if (editor.state.selection.empty && !editor.isActive("link")) {
      chain.insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] });
    } else {
      chain.setLink({ href });
    }
    chain.run();
    setLinkOpen(false);
  };

  return (
    <div className={`rich-text${disabled ? " disabled" : ""}`}>
      <div className="rich-text-toolbar" role="toolbar" aria-label={t.editor.toolbar}>
        <Select
          size="small"
          aria-label={t.editor.style}
          value={state.style}
          disabled={disabled}
          onChange={(_, d) => setStyle(d.value as BlockStyle)}
        >
          <option value="normal">{t.editor.normal}</option>
          <option value="heading">{t.editor.heading}</option>
          <option value="highlight">{t.editor.highlight}</option>
        </Select>
        <ToggleButton
          size="small"
          appearance="subtle"
          icon={<TextBold20Regular />}
          aria-label={t.editor.bold}
          title={t.editor.bold}
          checked={state.bold}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleBold().run()}
        />
        <ToggleButton
          size="small"
          appearance="subtle"
          icon={<TextItalic20Regular />}
          aria-label={t.editor.italic}
          title={t.editor.italic}
          checked={state.italic}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        />
        <Popover
          open={linkOpen}
          trapFocus
          onOpenChange={(_, d) => {
            if (d.open) setUrl((editor.getAttributes("link").href as string | undefined) ?? "");
            setLinkOpen(d.open);
          }}
        >
          <PopoverTrigger disableButtonEnhancement>
            <ToggleButton
              size="small"
              appearance="subtle"
              icon={<Link20Regular />}
              aria-label={t.editor.link}
              title={t.editor.link}
              checked={state.link}
              disabled={disabled}
            />
          </PopoverTrigger>
          <PopoverSurface>
            <div className="rich-text-link">
              <Input
                value={url}
                placeholder="https://..."
                aria-label={t.editor.link}
                onChange={(_, d) => setUrl(d.value)}
                onKeyDown={(event) => event.key === "Enter" && applyLink()}
              />
              <Button appearance="primary" disabled={!HTTPS_LINK.test(url.trim())} onClick={applyLink}>
                {t.editor.apply}
              </Button>
              {state.link && (
                <Button
                  onClick={() => {
                    editor.chain().focus().extendMarkRange("link").unsetLink().run();
                    setLinkOpen(false);
                  }}
                >
                  {t.editor.removeLink}
                </Button>
              )}
            </div>
          </PopoverSurface>
        </Popover>
        <ToggleButton
          size="small"
          appearance="subtle"
          icon={<TextBulletList20Regular />}
          aria-label={t.editor.bulletList}
          title={t.editor.bulletList}
          checked={state.bulletList}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        />
        <ToggleButton
          size="small"
          appearance="subtle"
          icon={<TextNumberListLtr20Regular />}
          aria-label={t.editor.numberedList}
          title={t.editor.numberedList}
          checked={state.orderedList}
          disabled={disabled}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        />
      </div>
      <div className="rich-text-area">
        {state.empty && <span className="rich-text-placeholder">{placeholder}</span>}
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

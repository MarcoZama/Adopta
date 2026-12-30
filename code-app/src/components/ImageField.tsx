import { useRef, useState } from "react";
import { Button, Field, Input, Spinner } from "@fluentui/react-components";
import { Delete20Regular, ImageAdd20Regular } from "@fluentui/react-icons";
import { useI18n } from "../i18n";
import { compressImage, isEmbeddedImage } from "../lib/image";
import { HTTPS_LINK } from "../lib/format";

interface ImageFieldProps {
  image: string;
  alt: string;
  onChange: (changes: { image?: string; imageAlt?: string }) => void;
}

/** Optional card image: an uploaded file embedded in the card, or a public HTTPS link. */
export function ImageField({ image, alt, onChange }: ImageFieldProps) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState(false);
  const embedded = isEmbeddedImage(image);
  const invalidLink = !embedded && !!image.trim() && !HTTPS_LINK.test(image.trim());

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    setFailed(false);
    const result = await compressImage(file);
    setReading(false);
    if (result) onChange({ image: result });
    else setFailed(true);
  };

  return (
    <>
      <Field
        label={t.compose.imageField}
        hint={embedded ? t.compose.imageEmbedded(Math.ceil((image.length * 3) / 4 / 1024)) : t.compose.imageHint}
        validationMessage={failed ? t.compose.imageFailed : invalidLink ? t.compose.invalidImageLink : undefined}
      >
        <div className="image-field">
          {!embedded && (
            <Input
              className="image-link"
              value={image}
              maxLength={2048}
              placeholder="https://.../immagine.png"
              onChange={(_, d) => onChange({ image: d.value })}
            />
          )}
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp,image/bmp"
            hidden
            onChange={(event) => {
              void upload(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <Button icon={reading ? <Spinner size="tiny" /> : <ImageAdd20Regular />} disabled={reading} onClick={() => input.current?.click()}>
            {t.compose.uploadImage}
          </Button>
          {image && (
            <Button
              icon={<Delete20Regular />}
              onClick={() => {
                setFailed(false);
                onChange({ image: "", imageAlt: "" });
              }}
            >
              {t.compose.removeImage}
            </Button>
          )}
        </div>
      </Field>
      {image && (
        <Field label={t.compose.imageAlt} hint={t.compose.imageAltHint}>
          <Input value={alt} maxLength={200} onChange={(_, d) => onChange({ imageAlt: d.value })} />
        </Field>
      )}
    </>
  );
}

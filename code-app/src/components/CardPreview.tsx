import { useEffect, useState } from "react";
import { Avatar, Button, Caption1, Text } from "@fluentui/react-components";
import { Eye20Regular } from "@fluentui/react-icons";
import type { CardLanguage } from "../data/types";
import { useI18n } from "../i18n";
import { CARD_BUTTONS } from "../i18n/messages";
import { CardBody } from "./CardBody";
import { Section } from "./Section";

interface CardPreviewProps {
  agentName: string;
  logoUrl?: string;
  title: string;
  body: string;
  format: string;
  image: string;
  imageAlt: string;
  brandingImage: string;
  brandingType: "logo" | "banner";
  showBranding: boolean;
  imagePosition: "before" | "after";
  cardMessage: string;
  /** Language of the communication: the buttons are in this language, whatever the app language. */
  language: CardLanguage;
}

/** Approximation of the Teams card sent by the delivery flow. */
export function CardPreview({
  agentName, logoUrl, title, body, format, image, imageAlt, brandingImage, brandingType, showBranding, imagePosition,
  cardMessage, language,
}: CardPreviewProps) {
  const { t } = useI18n();
  const buttons = CARD_BUTTONS[language];
  const [imageBlocked, setImageBlocked] = useState(false);
  useEffect(() => setImageBlocked(false), [image]);
  const cardImage = image.trim() && !imageBlocked ? (
    <img className="preview-image" src={image.trim()} alt={imageAlt} onError={() => setImageBlocked(true)} />
  ) : image.trim() ? (
    <Caption1 className="muted">{t.preview.imageUnavailable}</Caption1>
  ) : null;
  return (
    <Section className="preview" icon={<Eye20Regular />} title={t.preview.title} hint={t.preview.hint}>
      <div className="preview-stage">
        <div className="preview-chat">
          <Avatar
            name={agentName}
            image={logoUrl ? { src: logoUrl } : undefined}
            color="brand"
            size={32}
            shape="square"
          />
          <div className="preview-bubble">
            <Caption1 className="muted">{agentName}</Caption1>
            <div className="preview-card">
              {showBranding && brandingImage && (
                <img
                  className={brandingType === "banner" ? "preview-branding preview-banner" : "preview-branding preview-logo"}
                  src={brandingImage}
                  alt={brandingType === "banner" ? t.compose.bannerAlt : t.compose.logoAlt}
                />
              )}
              <Text weight="semibold" size={400} className="preview-title">
                {title.trim() || t.preview.titlePlaceholder}
              </Text>
              {imagePosition === "before" && cardImage}
              {body.trim() ? (
                <CardBody body={body} format={format} />
              ) : (
                <Text className="preview-body placeholder">{t.preview.bodyPlaceholder}</Text>
              )}
              {imagePosition === "after" && cardImage}
              {/* The buttons post a message to the agent in the chat (AdoptaScheduleCommunication, Build_card). */}
              <div className="preview-buttons">
                <Button appearance="secondary" size="small" tabIndex={-1}>
                  {buttons.more}
                </Button>
                <Button appearance="secondary" size="small" tabIndex={-1}>
                  {buttons.ignore}
                </Button>
              </div>
              {cardMessage.trim() && <Text className="preview-body">{cardMessage.trim()}</Text>}
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}

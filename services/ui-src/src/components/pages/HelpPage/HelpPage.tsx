import { Box, Flex, Heading, Link, Text } from "@chakra-ui/react";
import { HelpCard, PageTemplate } from "components";
import { HELP_DESK_EMAIL_ADDRESS } from "../../../constants";
import { useBreakpoint } from "utils";

export const HelpPage = () => {
  const { isDesktop } = useBreakpoint();
  return (
    <PageTemplate>
      <Box>
        <Heading as="h1" variant="h1">
          How can we help you?
        </Heading>
        <Text>
          Question or feedback? Please email us and we will respond as soon as
          possible. You can also review our frequently asked questions below.
        </Text>
      </Box>
      <Flex flexDirection="column" gap="spacer4">
        <HelpCard icon="settings">
          <Text sx={sx.bodyText}>For technical support and login issues:</Text>
          <Text sx={sx.emailText}>
            Email {!isDesktop && <br />}
            <Link href={`mailto:${HELP_DESK_EMAIL_ADDRESS}`} target="_blank">
              {HELP_DESK_EMAIL_ADDRESS}
            </Link>
          </Text>
        </HelpCard>
        <HelpCard>
          <Text sx={sx.bodyText}>
            The application supports the following file types: BMP, TXT, CSV,
            ODT, ODS, ODP, MSG, PPT/PPTX/POTX, RTF, TIFF/TIF, GIF, JPG/JPEG,
            PNG, DOC/DOCM/DOCX, PDF, and XLS/XLTX/XLSX.
          </Text>
        </HelpCard>
      </Flex>
    </PageTemplate>
  );
};

const sx = {
  bodyText: {
    marginBottom: "spacer1",
  },
  emailText: {
    fontWeight: "body_md_link_bold",
  },
};

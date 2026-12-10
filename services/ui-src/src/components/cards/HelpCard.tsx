import { Flex, Image } from "@chakra-ui/react";
import { Card } from "components";
import settingsIcon from "assets/icons/icon_wrench_gear.svg";
import { ReactNode } from "react";

const iconMap = {
  settings: {
    image: settingsIcon,
    alt: "settings",
  },
};

export const HelpCard = ({ icon, children }: Props) => {
  return (
    <Card
      boxShadow="0px 3px 9px rgba(0, 0, 0, 0.2)"
      paddingBottom="spacer3 !important"
    >
      <Flex sx={sx.root}>
        {icon && (
          <Image
            src={iconMap[icon].image}
            alt={iconMap[icon].alt}
            sx={sx.icon}
          />
        )}
        <Flex sx={sx.cardContentFlex}>{children}</Flex>
      </Flex>
    </Card>
  );
};

interface Props {
  icon?: keyof typeof iconMap;
  children: ReactNode;
}

const sx = {
  root: {
    flexDirection: "row",
    textAlign: "left",
    ".mobile &": {
      flexDirection: "column",
    },
  },
  icon: {
    marginRight: "spacer4",
    boxSize: "78px",
    ".mobile &": {
      alignSelf: "center",
      marginRight: "0",
      marginBottom: "spacer2",
    },
  },
  cardContentFlex: {
    width: "100%",
    flexDirection: "column",
    justifyContent: "center",
  },
};

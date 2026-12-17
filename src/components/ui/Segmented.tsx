import { Box, HStack, Icon, type BoxProps } from '@chakra-ui/react';
import type { ElementType, ReactNode } from 'react';

interface Option<T extends string> {
  value: T;
  label: ReactNode;
  icon?: ElementType;
  ariaLabel?: string;
  testId?: string;
}

interface Props<T extends string> extends Omit<BoxProps, 'onChange'> {
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
}

/**
 * Pick one of a few: Table or Calendar, Month or Agenda, the sort order, the
 * language. Chosen is `brand.chosen` on every control in the admin, the same as the
 * filter chips and the tabs; it used to be three different golds.
 */
function Segmented<T extends string>({ options, value, onChange, label, ...rest }: Props<T>) {
  return (
    <HStack role="group" aria-label={label} spacing={0} p="3px" bg="white" border="1px solid" borderColor="gray.200" borderRadius="full" w="fit-content" maxW="100%" {...rest}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Box
            key={o.value}
            as="button"
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={active}
            aria-label={o.ariaLabel}
            data-testid={o.testId}
            display="inline-flex"
            alignItems="center"
            justifyContent="center"
            gap={2}
            borderRadius="full"
            px={3.5}
            minH={{ base: '40px', md: '34px' }}
            textStyle="tabLabel"
            whiteSpace="nowrap"
            color={active ? 'white' : 'gray.600'}
            bg={active ? 'brand.chosen' : 'transparent'}
            transition="background 0.15s, color 0.15s"
            sx={{
              WebkitTapHighlightColor: 'transparent',
              '@media (hover: hover)': { '&:hover': active ? {} : { color: 'brand.accentText' } },
            }}
          >
            {o.icon && <Icon as={o.icon} boxSize={3} />}
            {o.label}
          </Box>
        );
      })}
    </HStack>
  );
}

export default Segmented;

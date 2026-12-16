import { Icon, IconButton, type IconButtonProps } from '@chakra-ui/react';
import type { ElementType } from 'react';

interface Props extends Omit<IconButtonProps, 'icon' | 'aria-label' | 'size' | 'variant'> {
  icon: ElementType;
  label: string;
  iconSize?: number;
  /** Deletes or removes something. */
  danger?: boolean;
}

/** Every icon-only action in the admin: refresh, export, edit. 44px, quiet until pointed at. */
const AdminIconButton = ({ icon, label, iconSize = 4, danger = false, ...rest }: Props) => (
  <IconButton
    aria-label={label}
    title={label}
    icon={<Icon as={icon} boxSize={iconSize} />}
    variant="ghost"
    size="md"
    minW="44px"
    minH="44px"
    flexShrink={0}
    color={danger ? 'red.600' : 'gray.600'}
    _hover={danger ? { color: 'red.700', bg: 'red.50' } : { color: 'gray.800', bg: 'gray.100' }}
    _active={{ bg: danger ? 'red.100' : 'gray.200' }}
    sx={{ WebkitTapHighlightColor: 'transparent' }}
    {...rest}
  />
);

export default AdminIconButton;

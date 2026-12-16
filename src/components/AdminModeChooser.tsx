import { Box, VStack, Text, SimpleGrid, Icon, } from '@chakra-ui/react';
import FaFileSignature from '../icons/fa/FaFileSignature';
import FaImages from '../icons/fa/FaImages';
import { useAdminLang } from '../i18n/admin';
import AdminPageHeader from './ui/AdminPageHeader';

interface Props {
  onPick: (mode: 'full' | 'gallery') => void;
  onCancel: () => void;
}

const AdminModeChooser = ({ onPick, onCancel }: Props) => {
  const { t } = useAdminLang();
  return (
    <Box maxW="900px" mx="auto" px={{ base: 4, md: 6 }} py={{ base: 6, md: 8 }}>
      <AdminPageHeader
        title={t.modeChooser.title}
        onBack={onCancel}
        backLabel={t.common.back}
      />

      <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
        <Card
          icon={FaFileSignature}
          title={t.modeChooser.fullTitle}
          description={t.modeChooser.fullDescription}
          onClick={() => onPick('full')}
        />
        <Card
          icon={FaImages}
          title={t.modeChooser.galleryOnlyTitle}
          description={t.modeChooser.galleryOnlyDescription}
          onClick={() => onPick('gallery')}
        />
      </SimpleGrid>
    </Box>
  );
};

function Card({
  icon,
  title,
  description,
  onClick,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <Box
      as="button"
      type="button"
      onClick={onClick}
      bg="white"
      border="1px solid"
      borderColor="gray.200"
      borderRadius="md"
      px={{ base: 5, md: 7 }}
      py={{ base: 6, md: 8 }}
      textAlign="left"
      cursor="pointer"
      transition="all 0.2s"
      // Touch devices trigger `:hover` on tap and get stuck in the lifted
      // state until the next tap elsewhere, gate the lift behind a real
      // hover-capable pointer, and pair it with an explicit press state.
      _active={{ borderColor: 'brand.accent', bg: 'rgba(201, 169, 110, 0.06)' }}
      sx={{
        WebkitTapHighlightColor: 'transparent',
        '@media (hover: hover)': {
          '&:hover': {
            borderColor: 'brand.accent',
            transform: 'translateY(-2px)',
            boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
          },
        },
      }}
    >
      <VStack align="flex-start" spacing={3}>
        <Icon as={icon} boxSize={6} color="brand.accent" />
        <Text fontSize="lg" fontWeight="500" color="gray.800">
          {title}
        </Text>
        <Text fontSize="sm" color="gray.600" lineHeight="1.6" fontWeight="400">
          {description}
        </Text>
      </VStack>
    </Box>
  );
}

export default AdminModeChooser;

import { View, Text } from 'react-native';
import { colors } from '../../features/dashboard/dashboard.styles';

export default function ComingSoonScreen() {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        justifyContent: 'center',
        alignItems: 'center',
      }}
    >
      <Text>Coming soon</Text>
    </View>
  );
}

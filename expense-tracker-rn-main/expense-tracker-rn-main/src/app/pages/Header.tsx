
import React, { useState } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  TouchableOpacity,   // gives touch feedback (dims) on the avatar
  Modal,              // native overlay used for the profile sheet
  Pressable,          // the dimmed backdrop that closes the modal on tap
} from 'react-native';
import Profile from './Profile';

const Header = () => {

  const [modalVisible, setModalVisible] = useState(false);

  return (
    <View style={styles.header}>
      <Image source={require('../../../assets/logo.png')} style={styles.logo} resizeMode="contain" />

      <Text style={styles.title}>EaseExpense AI</Text>

      {/* Tap avatar -> open the profile modal. */}
      <TouchableOpacity onPress={() => setModalVisible(true)}>
        <Image source={require('../../../assets/avatar.png')} style={styles.profile} resizeMode="cover" />
      </TouchableOpacity>

      {/* animationType="fade" -> soft fade-in; transparent -> see content behind. */}
      <Modal transparent visible={modalVisible} animationType="fade">
        {/* Tapping the dimmed backdrop closes the modal. */}
        <Pressable style={styles.overlay} onPress={() => setModalVisible(false)}>
        </Pressable>
        {/* Profile gets a closeModal callback so its actions can dismiss the sheet. */}
        <Profile closeModal={() => setModalVisible(false)} />
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    height: 60,
    paddingHorizontal: 16,
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
  },
  logo: {
    width: 40,
    height: 40,
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
  },
  profile: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
});

export default Header;

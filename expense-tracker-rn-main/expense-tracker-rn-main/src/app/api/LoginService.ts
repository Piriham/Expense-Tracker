import AsyncStorage from '@react-native-async-storage/async-storage';
import { SERVER_BASE_URL } from '../config/config';

class LoginService {

    constructor() {}

    async isLoggedIn(){
        console.log('Inside login');
        const accessToken = await AsyncStorage.getItem('accessToken');
        console.log('Token is ' + accessToken);
        const response = await fetch(`${SERVER_BASE_URL}/auth/v1/ping`, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + accessToken,       // The token under test
            'X-Requested-With': 'XMLHttpRequest',          // Marks this as an AJAX-style call
          },
        });
        const responseBody = await response.text();
        console.log("Response body in isLoggedIn(): ", responseBody);
        const isValidUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(responseBody.trim());
        return isValidUUID;
      };

}

export default LoginService;